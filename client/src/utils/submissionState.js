export async function runWithSubmittingState(task, setIsSubmitting) {
  setIsSubmitting(true);
  try {
    return await task();
  } finally {
    setIsSubmitting(false);
  }
}
