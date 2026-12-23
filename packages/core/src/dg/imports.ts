// One entry for every format that can be brought in: looks at the text and picks the reader.
import { fromDrawio, isDrawio } from './drawio.js';
import { fromMermaid, type Imported } from './import.js';
import { fromMermaidER, fromSQL, isMermaidER, isSQL } from './sql.js';

export type ImportKind = 'drawio' | 'sql' | 'mermaid-er' | 'mermaid';

export async function importDiagram(text: string, figId = 'imported'): Promise<Imported & { kind: ImportKind }> {
  if (isDrawio(text)) return { kind: 'drawio', ...(await fromDrawio(text, figId)) };
  if (isMermaidER(text)) return { kind: 'mermaid-er', ...fromMermaidER(text, figId) };
  if (isSQL(text)) return { kind: 'sql', ...fromSQL(text, figId) };
  return { kind: 'mermaid', ...fromMermaid(text, figId) };
}
