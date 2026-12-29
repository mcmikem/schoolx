/** Send a crash to Sentry, fetching the reporting kit only when one happens. */
export function reportError(error: unknown) {
  void import("@sentry/nextjs")
    .then((Sentry) => Sentry.captureException(error))
    .catch(() => {
      // Reporting is best effort: offline, the chunk may not be available.
    });
}
