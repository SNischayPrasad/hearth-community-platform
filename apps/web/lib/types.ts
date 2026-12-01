export type Role = 'ADMIN' | 'MOD' | 'MEMBER';
export type VoteType = 'UP' | 'DOWN';

export interface UserCard { id: string; username: string; name: string | null; avatarUrl: string | null; role: Role }
export interface Me extends UserCard { email: string; bio: string | null; createdAt: string }
export interface Category { id: string; name: string; slug: string; desc: string | null; color: string; postCount?: number }
export interface Tag { id: string; name: string; slug: string; postCount?: number }

export interface Post {
  id: string; title: string; contentMd: string; excerpt?: string; createdAt: string; updatedAt: string;
  score: number; commentCount: number; hidden: boolean;
  author: UserCard; category: Category; tags: Tag[];
  myVote: VoteType | null; bookmarked: boolean;
}

export interface Comment {
  id: string; postId: string; parentId: string | null; contentMd: string; createdAt: string;
  score: number; hidden: boolean; author: UserCard; myVote: VoteType | null;
}

export interface PostDetail extends Post { comments: Comment[] }

export interface Message {
  id: string; roomId: string; authorId: string; type: 'TEXT' | 'IMAGE' | 'FILE';
  text: string | null; fileUrl: string | null; createdAt: string; author: UserCard;
  clientId?: string; pending?: boolean; failed?: string;
}

export interface Channel { id: string; kind: 'CHANNEL'; name: string; slug: string; topic: string | null; memberCount: number; unread: number }
export interface DmRoom { id: string; kind: 'DM'; other: UserCard; lastMessage: Message | null; unread: number }

export interface Notification {
  id: string; kind: 'mention' | 'reply' | 'dm' | 'system' | 'digest'; seen: boolean; createdAt: string;
  payload: { title: string; body?: string; postId?: string; roomId?: string; href?: string; actor?: string; posts?: { id: string; title: string; score: number }[] };
}
