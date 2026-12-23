// Builds decks off the main thread: large diagrams take seconds to route.
import { buildDeck, type DeckFiles } from 'archdeck-core';
import { loadPack, packsIn } from './iconPacks';

export interface BuildRequest { id: number; files: DeckFiles }

self.onmessage = async (e: MessageEvent<BuildRequest>) => {
  const { id, files } = e.data;
  const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
  // icon packs the deck uses (icon=lucide:…) load before the build, once per worker
  await Promise.all(packsIn(Object.values(files).filter((v): v is string => typeof v === 'string')).map(loadPack));
  try {
    post({ id, ok: true, ...buildDeck(files) });
  } catch (err) {
    post({ id, ok: false, error: (err as Error).message });
  }
};
