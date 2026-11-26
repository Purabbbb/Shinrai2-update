import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { api } from '../services/api';
import { formatDate, statusLabel } from '../types/complaints';

interface BlockStat {
  blockId: string | null;
  blockName: string;
  total: number;
  open: number;
  high: number;
  escalated: number;
}

interface BlockIssue {
  id: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  blockName: string;
  label: string;
  departmentName: string | null;
  createdAt: string;
  breached: boolean;
}

export default function CommunityMap() {
  const [blocks, setBlocks] = useState<BlockStat[]>([]);
  const [issues, setIssues] = useState<BlockIssue[]>([]);
  const [selectedBlock, setSelectedBlock] = useState('');

  async function load(blockId = '') {
    const qs = blockId ? `?blockId=${blockId}` : '';
    const res = await api<{ blocks: BlockStat[]; issues: BlockIssue[] }>(`/map/issues${qs}`);
    setBlocks(res.blocks);
    setIssues(res.issues);
  }

  useEffect(() => { void load(selectedBlock); }, [selectedBlock]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div>
        <h1>Issues by Campus Block</h1>
        <p className="muted">Live overview of campus issues grouped by building/block (confidential reports are excluded).</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.85rem' }}>
        {blocks.map(b => (
          <button
            key={b.blockName}
            type="button"
            onClick={() => setSelectedBlock(b.blockId === selectedBlock ? '' : (b.blockId || ''))}
            className="panel"
            style={{
              padding: '1rem',
              textAlign: 'left',
              cursor: 'pointer',
              borderColor: selectedBlock && b.blockId === selectedBlock ? '#0d9488' : undefined,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
              <Building2 size={17} color="#0d9488" />
              <strong>{b.blockName}</strong>
            </div>
            <div style={{ fontSize: '0.85rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span>Open: <strong>{b.open}</strong></span>
              <span>Total: {b.total}</span>
              {b.high > 0 && <span style={{ color: '#b91c1c' }}>High: {b.high}</span>}
              {b.escalated > 0 && <span style={{ color: '#b45309' }}>Escalated: {b.escalated}</span>}
            </div>
          </button>
        ))}
      </div>

      <section className="panel" style={{ padding: '1rem' }}>
        <h3>Recent Campus Issues {selectedBlock ? '(Filtered by Block)' : ''}</h3>
        {issues.length === 0 ? <p className="muted">No issues recorded for this selection.</p> : (
          <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.75rem' }}>
            {issues.slice(0, 30).map(item => (
              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', paddingBottom: '0.5rem', borderBottom: '1px solid #f1f5f9' }}>
                <div>
                  <strong>{item.id} · {item.title}</strong>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>
                    {item.category} · {item.label} · {item.departmentName || 'Pending routing'} · {formatDate(item.createdAt)}
                  </div>
                </div>
                <span className="phase-badge"><span />{statusLabel(item.status)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
