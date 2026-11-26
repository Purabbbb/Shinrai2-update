import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, BellPlus, Building2, Check, ShieldCheck } from 'lucide-react';
import { useResource } from '../../hooks/useResource';
import { useAuth } from '../../hooks/useAuth';
import { api } from '../../services/api';
import { ReportCard } from '../../components/community/ReportCard';
import { CommentThread } from '../../components/community/CommentThread';
import { CommentInput } from '../../components/community/CommentInput';
import { CommunityError, Pagination, SkeletonFeed, useCommunityAction } from '../../components/community/Common';
import type { Discussion, PublicComment, PublicReport } from '../../types/community';

export default function CommunityDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const [page, setPage] = useState(1);
  const [replyTo, setReplyTo] = useState<PublicComment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ensure = useCommunityAction();

  const report = useResource<{ report: PublicReport }>(`/community/reports/${id}`, { pollMs: 3000 });
  const comments = useResource<Discussion>(`/community/reports/${id}/comments?page=${page}`, { pollMs: 3000 });

  useEffect(() => {
    if (location.hash && comments.data) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [id, location.hash, !!comments.data]);

  function refresh() { report.refresh(); comments.refresh(); }

  async function follow() {
    if (!ensure() || !report.data || busy) return;
    setBusy(true);
    setError('');
    try {
      await api(`/community/reports/${id}/follow`, { method: 'POST', body: JSON.stringify({ active: !report.data.report.following }) });
      report.refresh();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const item = report.data?.report;

  return (
    <div className="cm-detail">
      <Link className="cm-back" to="/community"><ArrowLeft size={19} />Campus Feed</Link>
      <div className="cm-detail-heading"><h1>Issue details</h1><span>{id}</span></div>
      <CommunityError error={report.error} retry={report.refresh} />
      {report.loading ? <SkeletonFeed /> : item && (
        <>
          <ReportCard report={item} detailed refresh={report.refresh} />
          <section className="cm-card cm-progress-card">
            <div className="cm-section-heading">
              <h2>Progress</h2>
              <button className={`cm-follow ${item.following ? 'is-following' : ''}`} disabled={busy} onClick={() => void follow()}>
                {item.following ? <Check size={16} /> : <BellPlus size={16} />}{item.following ? 'Following' : 'Follow discussion'}
              </button>
            </div>
            <CommunityError error={error} />
            {item.assignment && (
              <div className="cm-officer-info">
                <span className="cm-officer-avatar"><ShieldCheck size={24} /></span>
                <div><strong>{item.assignment.name}</strong><small>Department Staff</small></div>
              </div>
            )}
            <ol className="cm-timeline">
              {item.timeline.map((step, index) => (
                <li key={`${step.at}-${index}`}>
                  <span><Check size={12} /></span>
                  <div>
                    <strong>{step.label}</strong>
                    <time>{new Date(step.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
                  </div>
                </li>
              ))}
            </ol>
            <div className="cm-location-detail">
              <Building2 size={19} />
              <div><strong>{item.location.label}</strong><span>{item.location.blockName || 'Campus'}</span></div>
            </div>
            {user && user.role === 'ADMIN' && (
              <Link className="cm-link cm-case-link" to={`/admin/complaints/${id}`}>Open admin view</Link>
            )}
          </section>

          <section className="cm-card cm-discussion" id="discussion">
            <div className="cm-section-heading">
              <div><h2>Campus discussion</h2><p>Share updates or questions respectfully.</p></div>
              <span>{comments.data?.total ?? item.comments}</span>
            </div>
            <CommunityError error={comments.error} retry={comments.refresh} />
            {comments.loading ? <SkeletonFeed /> : comments.data?.comments.length ? (
              <CommentThread comments={comments.data.comments} reply={comment => { if (ensure()) setReplyTo(comment); }} refresh={comments.refresh} />
            ) : (
              <div className="cm-no-comments"><p>No comments yet.</p></div>
            )}
            {comments.data && <Pagination page={page} pages={comments.data.pages} change={setPage} />}
          </section>

          <CommentInput key={id} reportId={id!} replyTo={replyTo} clearReply={() => setReplyTo(null)} sent={() => { setPage(1); refresh(); }} />
        </>
      )}
    </div>
  );
}
