import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { databaseNameFromUri } from './helper.js';

describe('MongoDB integration URI validation', () => {
  it('accepts a valid mongodb+srv URI', () => {
    assert.equal(
      databaseNameFromUri(
        'mongodb+srv://integration-user:secret@example.mongodb.net/fasty_integration_test?retryWrites=true'
      ),
      'fasty_integration_test'
    );
  });

  it('accepts a valid standard multi-host mongodb URI', () => {
    assert.equal(
      databaseNameFromUri(
        'mongodb://integration-user:secret@host1:27017,host2:27017,host3:27017/fasty-integration-test?retryWrites=true'
      ),
      'fasty-integration-test'
    );
  });

  it('rejects an invalid URI', () => {
    assert.throws(
      () => databaseNameFromUri('not-a-mongodb-uri'),
      /must use mongodb:\/\/ or mongodb\+srv:\/\//
    );
  });

  it('rejects missing credentials', () => {
    assert.throws(
      () => databaseNameFromUri('mongodb://host/fasty_integration_test'),
      /must include MongoDB credentials/
    );
  });

  it('rejects a disallowed database name', () => {
    assert.throws(
      () => databaseNameFromUri('mongodb://integration-user:secret@host/production'),
      /must target only/
    );
  });

  it('rejects a missing database name', () => {
    assert.throws(
      () => databaseNameFromUri('mongodb://integration-user:secret@host'),
      /must include a database name/
    );
  });
});
