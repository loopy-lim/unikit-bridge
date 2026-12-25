export async function withResident<Handle, Result>(
  load: () => Promise<Handle>,
  use: (handle: Handle) => Promise<Result>,
  release: (handle: Handle) => Promise<unknown>,
): Promise<Result> {
  const handle = await load();
  let result: Result;
  try {
    result = await use(handle);
  } catch (error) {
    try {
      await release(handle);
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Resident operation and release failed', {
        cause: cleanupError,
      });
    }
    throw error;
  }
  await release(handle);
  return result;
}
