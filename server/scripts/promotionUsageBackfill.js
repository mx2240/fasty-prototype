function parseArguments(argv) {
  let apply = false;
  let dryRun = false;
  let confirmedDatabase;
  let confirmationProvided = false;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--apply') {
      if (apply) throw new Error('Duplicate --apply flag.');
      apply = true;
    } else if (argument === '--dry-run') {
      if (dryRun) throw new Error('Duplicate --dry-run flag.');
      dryRun = true;
    } else if (argument === '--confirm-database') {
      if (confirmationProvided) throw new Error('Duplicate database confirmation.');
      confirmationProvided = true;
      confirmedDatabase = argv[index + 1];
      if (!confirmedDatabase || confirmedDatabase.startsWith('--')) {
        throw new Error('--confirm-database requires an exact database name.');
      }
      index += 1;
    } else if (argument.startsWith('--confirm-database=')) {
      if (confirmationProvided) throw new Error('Duplicate database confirmation.');
      confirmationProvided = true;
      confirmedDatabase = argument.slice('--confirm-database='.length);
    } else {
      throw new Error('Unknown backfill option.');
    }
  }

  if (apply && dryRun) throw new Error('Choose either --apply or --dry-run, not both.');
  if (apply && !confirmedDatabase?.trim()) {
    throw new Error('--apply requires --confirm-database with the exact target database name.');
  }
  if (!apply && confirmationProvided) {
    throw new Error('--confirm-database is only valid together with --apply.');
  }

  return { apply, confirmedDatabase };
}

function withSession(query, session) {
  return session ? query.session(session) : query;
}

async function calculateUsageCounts({ Promotion, Order, session }) {
  const promotions = await withSession(Promotion.find(), session).lean();
  const results = [];

  for (const promotion of promotions) {
    const filters = [];
    if (promotion.code) filters.push({ 'promotion.code': promotion.code });
    filters.push({ 'promotion.promotionId': String(promotion._id) });
    const usageCount = await withSession(Order.countDocuments({
      status: { $ne: 'cancelled' },
      $or: filters
    }), session).exec();
    results.push({ promotion, usageCount });
  }

  return results;
}

/**
 * Runs the backfill using injected dependencies so the safety and failure paths
 * can be tested without loading credentials or contacting a database.
 */
export async function runPromotionUsageBackfill({
  argv = [],
  dbMode,
  mongodbUri,
  connect,
  disconnect,
  getDatabaseName,
  startSession,
  Promotion,
  Order,
  log = console.log,
  warn = (message) => console.error(message)
}) {
  const { apply, confirmedDatabase } = parseArguments(argv);
  if (dbMode !== 'mongodb' || !mongodbUri) {
    throw new Error('DB_MODE=mongodb and a configured MongoDB connection are required.');
  }

  let connectionAttempted = false;
  let session;
  let committed = false;
  let result;
  let successMessage;
  let operationError;
  const cleanupErrors = [];
  const reportWarning = (message) => {
    try {
      warn(message);
    } catch {
      // Warning output must not replace the committed result or original error.
    }
  };

  try {
    connectionAttempted = true;
    await connect(mongodbUri);
    const actualDatabase = getDatabaseName();
    if (!actualDatabase) throw new Error('The connected MongoDB database name could not be determined.');

    if (apply && actualDatabase !== confirmedDatabase) {
      throw new Error('The connected database does not match --confirm-database.');
    }

    if (!apply) {
      const results = await calculateUsageCounts({ Promotion, Order });
      result = { mode: 'dry-run', database: actualDatabase, promotionsToUpdate: results.length };
      successMessage = `[backfill] Dry run; database: ${actualDatabase}; promotions that would be updated: ${results.length}`;
    } else {
      if (typeof startSession !== 'function') {
        throw new Error('MongoDB transactions are required for a safe apply.');
      }
      session = await startSession();
      let updatedCount = 0;
      await session.withTransaction(async () => {
        const results = await calculateUsageCounts({ Promotion, Order, session });
        for (const { promotion, usageCount } of results) {
          await Promotion.updateOne(
            { _id: promotion._id },
            { $set: { usageCount } },
            { session }
          );
        }
        updatedCount = results.length;
      });

      committed = true;
      result = { mode: 'apply', database: actualDatabase, promotionsUpdated: updatedCount };
      successMessage = `[backfill] Applied usageCount backfill to ${updatedCount} promotions in database: ${actualDatabase}`;
    }
  } catch (error) {
    operationError = error;
  }

  // Attempt both cleanup operations independently so one failure cannot prevent
  // the other, or replace an operation/transaction failure.
  if (session) {
    try {
      await session.endSession();
    } catch (error) {
      cleanupErrors.push(error);
    }
  }
  if (connectionAttempted) {
    try {
      await disconnect();
    } catch (error) {
      cleanupErrors.push(error);
    }
  }

  if (committed) {
    if (cleanupErrors.length) {
      reportWarning('[backfill] Warning: migration committed successfully, but cleanup did not complete. Changes remain committed; error details suppressed.');
    }
    if (operationError) {
      reportWarning('[backfill] Warning: migration committed successfully, but post-commit processing failed. Changes remain committed; error details suppressed.');
    }
    try {
      log(successMessage);
    } catch {
      reportWarning('[backfill] Warning: migration committed successfully, but completion output failed. Changes remain committed; error details suppressed.');
    }
    return result;
  }

  if (operationError) {
    if (cleanupErrors.length) {
      reportWarning('[backfill] Warning: cleanup also failed after the migration error; error details suppressed.');
    }
    throw operationError;
  }

  if (cleanupErrors.length) {
    throw new Error('Dry run completed, but database cleanup did not complete.');
  }
  log(successMessage);
  return result;
}
