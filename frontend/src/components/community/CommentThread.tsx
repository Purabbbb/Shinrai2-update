import { Link } from 'react-router-dom';
import { MessageCircle, ShieldCheck } from 'lucide-react';
import type { PublicComment } from '../../types/community';
import { Avatar, LikeButton, RoleBadge, timeAgo } from './Common';
export function CommentThread({ comments, reply, refresh }: { comments: PublicComment[]; reply: (comment: PublicComment) => void; refresh: () => void }) {
  const ids = new Set(comments.map(comment => comment.id)); const roots = comments.filter(comment => !comment.parentId || !ids.has(comment.parentId));
  function render(comment: PublicComment, depth = 0): React.ReactNode { const official = !['STUDENT', 'FACULTY'].includes(comment.author.role); const children = comments.filter(item => item.parentId === comment.id).reverse();
    return <div className="cm-comment-tree" key={comment.id}><article id={`comment-${comment.id}`} className={`cm-comment ${official ? 'cm-official-reply' : ''}`}><header><Link to={`/community/profile/${comment.author.id}`} className="cm-comment-author"><Avatar author={comment.author} /><span><strong>{comment.author.name}</strong><small><RoleBadge role={comment.author.role} /><time dateTime={comment.createdAt}>{timeAgo(comment.createdAt)}</time></small></span></Link></header>{official && <span className="cm-official-caption"><ShieldCheck size={13} />Official reply</span>}{comment.parent && (depth === 0 || !ids.has(comment.parentId!)) && <blockquote>Replying to <strong>{comment.parent.name}</strong><span>{comment.parent.body}</span></blockquote>}<p>{comment.body}</p><footer><LikeButton kind="comments" id={comment.id} liked={comment.liked} count={comment.likes} refresh={refresh} compact /><button className="cm-engage cm-compact" disabled={comment.depth >= 4} onClick={() => reply(comment)}><MessageCircle size={14} />Reply</button></footer></article>{children.length > 0 && <div className={`cm-replies ${depth >= 2 ? 'cm-replies-flat' : ''}`}>{children.map(child => render(child, depth + 1))}</div>}</div>;
  }
  return <div className="cm-thread">{roots.map(comment => render(comment))}</div>;
}
