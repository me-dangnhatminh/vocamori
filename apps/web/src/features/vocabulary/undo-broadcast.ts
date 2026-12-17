import { UNDO_WORD_CHANGED } from '@vocamori/shared';

type DeletionEvent = {
  type: 'committed' | 'superseded';
  owner: string;
  kind: string;
  id: string;
  reason?: 'changed' | 'unverified';
};

type BroadcastHandlers = {
  onDeletion: (event: DeletionEvent) => void;
  onNotice: (text: string) => void;
  onChanged: () => void;
};

/** Interpret cross-tab messages without exposing another owner's deletion state. */
export function handleUndoBroadcast(data: unknown, owner: string | undefined, handlers: BroadcastHandlers): void {
  if (data && typeof data === 'object') {
    const message = data as Partial<DeletionEvent>;
    if (
      owner &&
      message.owner === owner &&
      (message.type === 'committed' || message.type === 'superseded') &&
      typeof message.kind === 'string' &&
      typeof message.id === 'string'
    ) {
      if (message.type === 'superseded') {
        if (message.reason === 'changed') handlers.onNotice(UNDO_WORD_CHANGED);
        else if (message.reason === 'unverified')
          handlers.onNotice('This word could not be verified. It has been restored; refresh and try again.');
      }
      handlers.onDeletion(message as DeletionEvent);
    }
  }
  handlers.onChanged();
}
