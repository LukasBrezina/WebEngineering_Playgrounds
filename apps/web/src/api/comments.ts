import { API_BASE_URL, checkResponseOk } from './api';

export interface Comment {
  id: string;
  bearId: string;
  author: string;
  authorId: string | null;
  text: string;
  createdAt: string;
}

export interface CommentPage {
  items: Comment[];
  nextCursor: string | null;
}

const bearCommentsUrl = (bearId: string): string =>
  `${API_BASE_URL}/api/bears/${encodeURIComponent(bearId)}/comments`;

export const getComments = async (
  bearId: string,
  cursor?: string
): Promise<CommentPage> => {
  const query =
    cursor === undefined ? '' : `?cursor=${encodeURIComponent(cursor)}`;
  const response = await fetch(bearCommentsUrl(bearId) + query);
  await checkResponseOk(response);
  return (await response.json()) as CommentPage;
};

// Server-Sent Events for one bear; the browser reconnects itself and sends Last-Event-ID
export const subscribeToComments = (
  bearId: string,
  handlers: {
    onCreated: (comment: Comment) => void;
    onDeleted: (commentId: string) => void;
  }
): (() => void) => {
  const source = new EventSource(`${bearCommentsUrl(bearId)}/stream`);
  source.addEventListener('comment.created', (e) => {
    handlers.onCreated(JSON.parse(e.data as string) as Comment);
  });
  source.addEventListener('comment.deleted', (e) => {
    handlers.onDeleted((JSON.parse(e.data as string) as { id: string }).id);
  });
  return () => {
    source.close();
  };
};

export const createComment = async (
  bearId: string,
  author: string,
  text: string
): Promise<Comment> => {
  const response = await fetch(bearCommentsUrl(bearId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ author, text }),
  });
  await checkResponseOk(response);
  return (await response.json()) as Comment;
};

export const deleteComment = async (commentId: string): Promise<void> => {
  const response = await fetch(
    `${API_BASE_URL}/api/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' }
  );
  await checkResponseOk(response);
};
