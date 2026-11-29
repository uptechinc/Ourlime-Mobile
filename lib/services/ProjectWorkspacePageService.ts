import {
  documentId, endAt, limit, onSnapshot, onSnapshotsInSync, orderBy, query, startAfter,
  type CollectionReference, type QueryDocumentSnapshot, type QuerySnapshot,
} from 'firebase/firestore';

const WORKSPACE_PAGE_SIZE = 50;
// Adjacent ranges merge once their server-confirmed records fit in half a page. A split leaves at least
// 51 records in its two halves, so a merge never undoes a split, and a merged range needs 26 inserts to split again.
const WORKSPACE_MERGE_LIMIT = WORKSPACE_PAGE_SIZE / 2;

export type ProjectWorkspacePageUpdate<Entry> = { status: 'loading' } | { status: 'ready'; entries: Entry[] };

type WorkspaceRange<Entry> = {
  after?: string;
  through?: string;
  entries: Entry[] | null;
  records?: Map<string, Entry>;
  refreshFromServer?: boolean;
  // Set when a merge with this range was abandoned; cleared by its next server update, so a merge is not retried on the same data.
  mergeHold?: boolean;
  unsubscribe?: () => void;
};

type WorkspaceMerge<Entry> = { members: WorkspaceRange<Entry>[]; replacement: WorkspaceRange<Entry> };

export class ProjectWorkspacePageService {
  public subscribe<Entry>(
    collection: CollectionReference,
    decode: (document: QueryDocumentSnapshot) => Entry,
    onUpdate: (update: ProjectWorkspacePageUpdate<Entry>) => void,
    onError: (error: Error) => void,
  ): () => void {
    const first: WorkspaceRange<Entry> = { entries: null };
    const ranges = [first];
    let active = true;
    let ready = false;
    let changed = false;
    // At most one merge at a time. Its members keep publishing until the replacement holds a server-confirmed result.
    let merging: WorkspaceMerge<Entry> | null = null;

    // Publish only when every range holds a server-confirmed result, so a cached range never mixes into the result.
    const unsubscribeSync = onSnapshotsInSync(collection.firestore, () => {
      if (!active || !changed || ranges.some((entry) => entry.entries === null || entry.refreshFromServer)) return;
      changed = false;
      ready = true;
      onUpdate({ status: 'ready', entries: ranges.flatMap((entry) => entry.entries ?? []) });
    });
    const stop = () => {
      if (!active) return;
      active = false;
      unsubscribeSync();
      ranges.forEach((range) => range.unsubscribe?.());
      merging?.replacement.unsubscribe?.();
      merging = null;
    };
    // The caller keeps the last complete result while ranges reload or the client is offline.
    const markLoading = () => {
      if (!ready) return;
      ready = false;
      onUpdate({ status: 'loading' });
    };
    const handleFailure = (error: Error) => {
      if (!active) return;
      stop();
      onError(error);
    };
    const readRecords = (snapshot: QuerySnapshot) => {
      const records = new Map<string, Entry>();
      snapshot.docs.forEach((document) => records.set(document.id, decode(document)));
      return records;
    };

    const cancelMerge = (hold: boolean) => {
      if (!merging) return;
      merging.replacement.unsubscribe?.();
      if (hold) merging.members.forEach((member) => { member.mergeHold = true; });
      merging = null;
    };
    // Replace the first run of adjacent, server-confirmed ranges whose records fit within the merge limit.
    const proposeMerge = () => {
      if (!active || merging) return;
      for (let start = 0; start < ranges.length - 1; start += 1) {
        let size = 0;
        let end = start;
        for (; end < ranges.length; end += 1) {
          const candidate = ranges[end];
          if (candidate.entries === null || candidate.refreshFromServer || candidate.mergeHold) break;
          if (size + candidate.entries.length > WORKSPACE_MERGE_LIMIT) break;
          size += candidate.entries.length;
        }
        if (end - start < 2) continue;
        const members = ranges.slice(start, end);
        const replacement: WorkspaceRange<Entry> = { after: members[0].after, through: members[members.length - 1].through, entries: null };
        merging = { members, replacement };
        subscribeRange(replacement);
        return;
      }
    };
    const completeMerge = (pending: WorkspaceMerge<Entry>, snapshot: QuerySnapshot) => {
      // Wait for the server; the members still hold the current result.
      if (snapshot.metadata.fromCache) return;
      // Records were added meanwhile: keep the members and let them pick up the inserts first.
      if (snapshot.size > WORKSPACE_PAGE_SIZE) { cancelMerge(true); return; }
      const start = ranges.indexOf(pending.members[0]);
      if (start < 0 || pending.members.some((member, offset) => ranges[start + offset] !== member)) { cancelMerge(false); return; }
      const { replacement } = pending;
      try {
        replacement.records = readRecords(snapshot);
      } catch (error: unknown) {
        handleFailure(error instanceof Error ? error : new Error('Project workspace records could not be read.'));
        return;
      }
      replacement.entries = snapshot.docs.map((document) => replacement.records?.get(document.id) ?? decode(document));
      ranges.splice(start, pending.members.length, replacement);
      merging = null;
      pending.members.forEach((member) => member.unsubscribe?.());
      changed = true;
      proposeMerge();
    };

    const subscribeRange = (range: WorkspaceRange<Entry>) => {
      const page = query(collection, orderBy(documentId()),
        ...(range.after ? [startAfter(range.after)] : []),
        ...(range.through ? [endAt(range.through)] : []),
        limit(WORKSPACE_PAGE_SIZE + 1));
      range.unsubscribe = onSnapshot(page, { includeMetadataChanges: true }, (snapshot) => {
        if (!active) return;
        if (merging?.replacement === range) { completeMerge(merging, snapshot); return; }
        const index = ranges.indexOf(range);
        if (index < 0) return;
        if (snapshot.metadata.fromCache) {
          range.refreshFromServer = true;
          markLoading();
          return;
        }
        if (snapshot.size > WORKSPACE_PAGE_SIZE) {
          if (merging?.members.includes(range)) cancelMerge(false);
          // Fixed ID bounds keep adjacent ranges valid when a record is added or removed.
          // Split an existing bounded range in half to leave room for future inserts.
          const boundary = snapshot.docs[(range.through ? WORKSPACE_PAGE_SIZE / 2 : WORKSPACE_PAGE_SIZE) - 1].id;
          const leading: WorkspaceRange<Entry> = { after: range.after, through: boundary, entries: null };
          const trailing: WorkspaceRange<Entry> = { after: boundary, through: range.through, entries: null };
          ranges.splice(index, 1, leading, trailing);
          range.unsubscribe?.();
          markLoading();
          subscribeRange(leading);
          subscribeRange(trailing);
          return;
        }
        const changes = snapshot.docChanges();
        if (!range.refreshFromServer && range.records && changes.length === 0) return;
        try {
          const records = range.refreshFromServer || !range.records ? readRecords(snapshot) : range.records;
          if (records === range.records) {
            for (const { doc: document, type } of changes) {
              if (type === 'removed') records.delete(document.id);
              else records.set(document.id, decode(document));
            }
          }
          range.records = records;
          range.refreshFromServer = false;
          range.mergeHold = false;
          range.entries = snapshot.docs.map((document) => records.get(document.id) ?? decode(document));
          changed = true;
        } catch (error: unknown) {
          handleFailure(error instanceof Error ? error : new Error('Project workspace records could not be read.'));
          return;
        }
        proposeMerge();
      }, (error) => { if (ranges.includes(range) || merging?.replacement === range) handleFailure(error); });
    };

    subscribeRange(first);
    return stop;
  }
}

export const projectWorkspacePageService = new ProjectWorkspacePageService();
