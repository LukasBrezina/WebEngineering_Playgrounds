import { EventEmitter } from 'node:events';
import type { Comment } from '../models/comments.js';
import { encodeCursor } from '../models/cursor.js';

// SSE event: id = cursor of comment, client sends it back as Last-Event-ID
export type CommentEvent =
  | { type: 'comment.created'; id: string; bearId: string; data: Comment }
  | {
      type: 'comment.deleted';
      id: string;
      bearId: string;
      data: { id: string };
    };

export const commentCreated = (comment: Comment): CommentEvent => ({
  type: 'comment.created',
  id: encodeCursor({ createdAt: comment.createdAt, id: comment.id }),
  bearId: comment.bearId,
  data: comment,
});

export const commentDeleted = (comment: Comment): CommentEvent => ({
  type: 'comment.deleted',
  id: encodeCursor({ createdAt: comment.createdAt, id: comment.id }),
  bearId: comment.bearId,
  data: { id: comment.id },
});

// "now" position of stream
export const startEventId = (): string =>
  encodeCursor({
    createdAt: new Date().toISOString(),
    id: '00000000-0000-0000-0000-000000000000',
  });

export interface CommentEventBus {
  publish: (event: CommentEvent) => void;
  subscribe: (listener: (event: CommentEvent) => void) => () => void;
}

export const createCommentEventBus = (): CommentEventBus => {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);
  return {
    publish: (event) => {
      emitter.emit('comment', event);
    },
    subscribe: (listener) => {
      emitter.on('comment', listener);
      return () => {
        emitter.off('comment', listener);
      };
    },
  };
};

// convert CommentEvent to SSE format
export const toSse = (event: CommentEvent): string =>
  `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`;
