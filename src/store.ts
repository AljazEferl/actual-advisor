// Small JSON-file store for what Actual does not know about:
// debt interest rates, manual assets, bucket mapping, account kinds, settings.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { AccountKind, Bucket, Debt, Settings } from './domain/types.ts';
import { defaultSettings } from './domain/types.ts';

export interface ManualAsset {
  id: string;
  name: string;
  kind: AccountKind;
  balance: number; // cents
}

export interface StoreData {
  version: 1;
  settings: Settings;
  debts: Debt[];
  manualAssets: ManualAsset[];
  bucketMap: Record<string, Bucket>; // Actual category id -> bucket
  accountKinds: Record<string, AccountKind>; // Actual account id -> kind
}

const empty = (): StoreData => ({
  version: 1,
  settings: { ...defaultSettings },
  debts: [],
  manualAssets: [],
  bucketMap: {},
  accountKinds: {},
});

export class Store {
  private data: StoreData = empty();
  private file: string;
  private writing: Promise<void> = Promise.resolve();

  constructor(dataDir: string) {
    this.file = join(dataDir, 'advisor.json');
  }

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as Partial<StoreData>;
      const base = empty();
      this.data = { ...base, ...raw, settings: { ...base.settings, ...(raw.settings ?? {}) } };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      this.data = empty();
    }
  }

  get(): StoreData {
    return structuredClone(this.data);
  }

  async update(fn: (d: StoreData) => void): Promise<StoreData> {
    const next = structuredClone(this.data);
    fn(next);
    this.data = next;
    // Serialise writes and write atomically (tmp + rename).
    this.writing = this.writing.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
      await rename(tmp, this.file);
    });
    await this.writing;
    return this.get();
  }
}
