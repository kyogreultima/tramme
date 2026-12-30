// A project made a template (plan S2.3): its fields worked out and kept in its document (meta.fields), the project marked
// in its manifest so the home screen offers it beside the templates that come with the app; using it makes a fresh copy.

import { stringifyDoc, type Registry } from '@tramme/core';
import { DOCUMENT, parseDocument, type Manifest } from '@tramme/project';
import { api } from './api.ts';
import { derivedFields } from './template-fields.ts';

/** the project becomes a template: the fields it shows written in its document when it declares none, then the mark */
export async function makeTemplate(id: string, reg: Registry): Promise<Manifest> {
  const read = await api.readText(id, DOCUMENT);
  if (!read) throw new Error(`${id}: no document`);
  const doc = parseDocument(read.text);
  if (!doc.meta.fields?.length) {
    doc.meta.fields = derivedFields(doc, reg);
    await api.write(id, DOCUMENT, new Blob([stringifyDoc(doc)], { type: 'application/json' }), { ifMatch: read.etag, type: 'application/json' });
  }
  return api.update(id, { template: true });
}

/** no longer offered as a template (its fields stay in the document: they do no harm) */
export const unmakeTemplate = (id: string) => api.update(id, { template: false });

/** a fresh project from one of the person's templates: a copy, named after it, not itself a template */
export const fromMyTemplate = (m: Manifest, name: string) => api.duplicate(m.id, name);
