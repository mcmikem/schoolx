/**
 * Finds a school's uploaded images that no record points to. Anything that
 * cannot be read throws, so a partial answer never leads to a deletion.
 */

const PAGE = 1000;

/** Every column that can point at a file, by bucket. */
const REFERENCES = {
  "student-photos": [
    ["students", "photo_url"],
    ["students", "passport_photo_url"],
    ["users", "avatar_url"],
  ],
  "school-logos": [
    ["schools", "logo_url"],
    ["schools", "signature_headteacher_url"],
    ["schools", "signature_class_teacher_url"],
  ],
} as const;

type Bucket = keyof typeof REFERENCES;
export type StoredFile = { bucket: Bucket; path: string };

const folderOf = (bucket: Bucket, schoolId: string) =>
  bucket === "student-photos" ? `${schoolId}/` : `schools/${schoolId}/`;

async function referencedPaths(admin: any, bucket: Bucket, folder: string): Promise<Set<string>> {
  const marker = `${bucket}/`;
  const paths = new Set<string>();
  for (const [table, column] of REFERENCES[bucket]) {
    // Matched on the file's folder, not the row's school: a record that moved
    // still keeps its file in use.
    for (let from = 0; ; ) {
      const { data, error } = await admin
        .from(table)
        .select(column)
        .like(column, `%${marker}${folder}%`)
        .order("id")
        .range(from, from + PAGE - 1);
      if (error || !data) throw new Error(`Could not read ${table}.${column}`);
      if (data.length === 0) break;
      for (const row of data) {
        const url = String(row[column]);
        const path = url.slice(url.indexOf(marker) + marker.length).split("?")[0];
        paths.add(path);
      }
      from += data.length;
    }
  }
  return paths;
}

async function listAll(admin: any, bucket: Bucket, folder: string): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; ) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: PAGE, offset });
    if (error || !data) throw new Error(`Could not list ${bucket}`);
    if (data.length === 0) break;
    for (const item of data) {
      if (item.id) files.push(`${folder}${item.name}`);
      else files.push(...(await listAll(admin, bucket, `${folder}${item.name}/`)));
    }
    offset += data.length;
  }
  return files;
}

export async function findUnusedFiles(admin: any, schoolId: string): Promise<StoredFile[]> {
  const unused: StoredFile[] = [];
  for (const bucket of Object.keys(REFERENCES) as Bucket[]) {
    const folder = folderOf(bucket, schoolId);
    const files = await listAll(admin, bucket, folder);
    const used = await referencedPaths(admin, bucket, folder);
    unused.push(...files.filter((path) => !used.has(path)).map((path) => ({ bucket, path })));
  }
  return unused;
}

export async function removeFiles(admin: any, files: StoredFile[]): Promise<void> {
  for (const { bucket, path } of files) {
    const { error } = await admin.storage.from(bucket).remove([path]);
    if (error) throw new Error(`Could not remove a file from ${bucket}`);
  }
}
