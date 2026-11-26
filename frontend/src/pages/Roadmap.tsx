import { ArrowLeft, ArrowRight, Check, Circle, Layers3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand, PhaseBadge } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { rolePath } from '../types';

const phases = [
  ['The foundation', 'Project setup, responsive web interface, MongoDB, authentication, and role-based access.'],
  ['A voice for every citizen', 'Citizen dashboard, complaint submission, image upload, geolocation, and complaint storage.'],
  ['Intelligence with a purpose', 'Modular complaint classification, configurable urgency scoring, and department routing.'],
  ['One issue. A shared concern.', 'Text similarity and geographical matching to associate nearby duplicate reports.'],
  ['From assignment to action', 'Officer task management, work notes, and before-and-after resolution evidence.'],
  ['A clear view of progress', 'Admin complaint queue, resolution verification, analytics, and SLA monitoring.'],
  ['A connected city', 'Interactive issue maps, density visualization, in-app notifications, and escalation.'],
  ['A new perspective on safety', 'A clearly labeled CCTV video analysis prototype, incident review, and in-app alerts.'],
  ['Ready for the demonstration', 'Final visual polish, workflow testing, realistic complaint data, and demonstration documentation.'],
];

export default function Roadmap() {
  const { user } = useAuth();
  return <div className="roadmap-page container"><header className="public-header"><Brand /><Link className="text-link" to={user ? rolePath(user.role) : '/'}><ArrowLeft size={16} />{user ? 'Back to workspace' : 'Back to home'}</Link></header><main id="main-content"><div className="roadmap-hero"><span className="feature-icon purple"><Layers3 size={24} /></span><span className="eyebrow muted">A CLEAR PATH FORWARD</span><h1>Built one meaningful<br /><span className="gradient-text">step at a time.</span></h1><p>SHINRAI’s development follows nine phases.<br />Reporting, analysis, duplicate matching, officer field work, verification, maps, notifications and prototype video review are available.</p><PhaseBadge /></div><div className="roadmap-list">{phases.map(([title, description], index) => <article key={title} className={index === 8 ? 'current' : ''}><span className="roadmap-node">{index < 9 ? <Check size={18} /> : <Circle size={11} />}</span><span className="roadmap-number">{String(index + 1).padStart(2, '0')}</span><div><div className="roadmap-title"><h2>{title}</h2><span>{index < 8 ? 'COMPLETE' : index === 8 ? 'CURRENT RELEASE' : 'PLANNED'}</span></div><p>{description}</p></div></article>)}</div><div className="roadmap-ending"><p>Start by exploring the three role-based workspaces.</p><Link className="btn btn-primary" to={user ? rolePath(user.role) : '/login'}>{user ? 'Open my workspace' : 'Try the demo'}<ArrowRight size={17} /></Link></div></main><footer className="public-footer"><span>SHINRAI · From Concern to Completion</span><span>University capstone web prototype</span></footer></div>;
}
