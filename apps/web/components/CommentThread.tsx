'use client';
import clsx from 'clsx';
import { Flag, MessageSquareReply, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/time';
import type { Comment } from '@/lib/types';
import { Avatar, RoleBadge, UserLink } from './ui';
import { Markdown } from './Markdown';
import { VoteButtons } from './VoteButtons';
import { Composer } from './Composer';

type Node = Comment & { children: Node[] };

function buildTree(list: Comment[]): Node[] {
  const map = new Map<string, Node>(list.map((c) => [c.id, { ...c, children: [] }]));
  const roots: Node[] = [];
  for (const n of map.values()) (n.parentId && map.get(n.parentId) ? map.get(n.parentId)!.children : roots).push(n);
  const sort = (ns: Node[]) => { ns.sort((a, b) => b.score - a.score || +new Date(a.createdAt) - +new Date(b.createdAt)); ns.forEach((n) => sort(n.children)); };
  sort(roots);
  return roots;
}

export function CommentThread({ postId, comments, onAdd, onFlag }: {
  postId: string; comments: Comment[]; onAdd: (c: Comment) => void; onFlag: (commentId: string) => void;
}) {
  const tree = useMemo(() => buildTree(comments), [comments]);
  return <div className="space-y-1">{tree.map((n) => <CommentNode key={n.id} node={n} postId={postId} depth={0} onAdd={onAdd} onFlag={onFlag} />)}</div>;
}

function CommentNode({ node, postId, depth, onAdd, onFlag }: { node: Node; postId: string; depth: number; onAdd: (c: Comment) => void; onFlag: (id: string) => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(true);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function reply() {
    if (!text.trim()) return;
    setBusy(true);
    try { onAdd(await api.post<Comment>('/comments', { postId, contentMd: text, parentId: node.id })); setText(''); setReplying(false); }
    catch (e) { alert((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className={clsx('relative', depth > 0 && 'ml-5 pl-4')}>
      {depth > 0 && <span className="absolute left-0 top-0 h-full w-px bg-gradient-to-b from-line/15 to-transparent" />}
      <div className="group rounded-xl py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <Avatar user={node.author} size={24} presence />
          <UserLink user={node.author} className="text-[13px]" />
          <RoleBadge role={node.author.role} />
          <span className="text-muted">· {timeAgo(node.createdAt)}</span>
          {node.children.length > 0 && (
            <button onClick={() => setOpen(!open)} className="ml-1 flex items-center gap-1 rounded-md px-1 text-muted hover:text-ink">
              {open ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}{!open && `${node.children.length} more`}
            </button>
          )}
        </div>
        <div className="mt-1.5 pl-8">
          {node.hidden
            ? <p className="text-sm italic text-muted/70">[removed]</p>
            : <Markdown className="!text-[14.5px] !leading-6">{node.contentMd}</Markdown>}
          <div className="mt-1.5 flex items-center gap-1 text-xs text-muted">
            <VoteButtons path={`/comments/${node.id}`} score={node.score} myVote={node.myVote} vertical={false} size="sm" />
            {user && depth < 5 && !node.hidden && (
              <button onClick={() => setReplying(!replying)} className="btn-ghost px-2 py-1 text-xs"><MessageSquareReply className="h-3.5 w-3.5" />Reply</button>
            )}
            {user && !node.hidden && (
              <button onClick={() => onFlag(node.id)} className="btn-ghost px-2 py-1 text-xs opacity-0 transition group-hover:opacity-100"><Flag className="h-3.5 w-3.5" />Report</button>
            )}
          </div>
          {replying && (
            <div className="mt-2 space-y-2">
              <Composer value={text} onChange={setText} minRows={3} placeholder={`Reply to @${node.author.username}…`} autoFocus />
              <div className="flex justify-end gap-2">
                <button onClick={() => setReplying(false)} className="btn-ghost">Cancel</button>
                <button onClick={reply} disabled={busy || !text.trim()} className="btn-primary">Reply</button>
              </div>
            </div>
          )}
        </div>
      </div>
      {open && node.children.map((c) => <CommentNode key={c.id} node={c} postId={postId} depth={depth + 1} onAdd={onAdd} onFlag={onFlag} />)}
    </div>
  );
}
