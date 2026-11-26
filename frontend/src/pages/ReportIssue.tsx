import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Camera, Check, CircleHelp, Crosshair, ImagePlus, Loader2, LockKeyhole, MapPin, Mic, Paperclip, Video, X } from 'lucide-react';
import { LocationMap } from '../components/LocationMap';
import { useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { api, ApiError } from '../services/api';
import { CATEGORIES, fileSize, type Complaint, type Coordinates, type ComplaintLocation } from '../types/complaints';

function FilePreview({ file, remove }: { file: File; remove: () => void }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => { const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
  return <div className="upload-preview">{failed ? <div className="preview-failed">Preview unavailable</div> : file.type.startsWith('image/') ? <img src={url || undefined} alt={`Preview of ${file.name}`} onError={() => setFailed(true)} /> : <video src={url || undefined} controls preload="metadata" onError={() => setFailed(true)} />}<div><strong>{file.name}</strong><span>{fileSize(file.size)}</span></div><button type="button" className="remove-file" onClick={remove} aria-label={`Remove ${file.name}`}><X size={15} /></button></div>;
}

export default function ReportIssue() {
  const { user } = useAuth(); const navigate = useNavigate(); const toast = useToast();
  const [form, setForm] = useState({ title: '', description: '', category: '', label: '', latitude: '', longitude: '' });
  const [source, setSource] = useState<ComplaintLocation['source']>('MANUAL');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [images, setImages] = useState<File[]>([]); const [video, setVideo] = useState<File | null>(null);
  const [error, setError] = useState(''); const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [locating, setLocating] = useState(false); const [locationMessage, setLocationMessage] = useState('');
  const [submitting, setSubmitting] = useState(false); const [fileError, setFileError] = useState('');
  const requestId = useRef(crypto.randomUUID()); const inFlight = useRef(false); const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const latitude = form.latitude === '' ? NaN : Number(form.latitude); const longitude = form.longitude === '' ? NaN : Number(form.longitude);
  const validLocation = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
  function setPoint(point: Coordinates, origin: ComplaintLocation['source'], meters: number | null = null) {
    setForm(current => ({ ...current, latitude: point.latitude.toFixed(6), longitude: point.longitude.toFixed(6) }));
    setSource(origin); setAccuracy(meters); setFieldErrors(current => ({ ...current, 'location.latitude': '', 'location.longitude': '' }));
  }
  function locate() {
    if (!navigator.geolocation) { setLocationMessage('Location is unavailable in this browser. Choose a location manually.'); return; }
    setLocating(true); setLocationMessage('');
    navigator.geolocation.getCurrentPosition(position => {
      if (!mounted.current) return;
      setPoint(position.coords, 'GPS', position.coords.accuracy); setLocating(false);
      setLocationMessage(`Device location selected (accuracy approximately ${Math.round(position.coords.accuracy)} m). Check that this is where the issue is.`);
    }, () => {
      if (!mounted.current) return;
      setLocating(false); setLocationMessage('Location permission unavailable. Please select the location manually on the map or enter coordinates.');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }
  function addImages(files: File[]) {
    setFileError('');
    if (images.length + files.length > 3) { setFileError('You can attach up to 3 images. Remove one before adding another.'); return; }
    if (files.some(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) { setFileError('Choose JPEG, PNG, or WebP images.'); return; }
    if (files.some(file => !file.size || file.size > 5 * 1024 * 1024)) { setFileError('Each image must be nonempty and 5 MB or smaller.'); return; }
    setImages(current => [...current, ...files]);
  }
  function addVideo(file?: File) {
    if (!file) return;
    setFileError('');
    if (!['video/mp4', 'video/webm'].includes(file.type) || !file.size || file.size > 20 * 1024 * 1024) { setFileError('Choose a nonempty MP4 or WebM video of 20 MB or less.'); return; }
    setVideo(file);
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (inFlight.current) return;
    const errors: Record<string, string> = {};
    if (form.title.trim().length < 5) errors.title = 'Add a title of at least 5 characters.';
    if (form.description.trim().length < 20) errors.description = 'Describe the issue in at least 20 characters.';
    if (form.label.trim().length < 3) errors['location.label'] = 'Add a street, area, or nearby landmark.';
    if (!validLocation) errors['location.latitude'] = 'Choose a valid location using GPS, the map, or latitude and longitude.';
    setFieldErrors(errors); setError('');
    if (Object.keys(errors).length) { document.getElementById(Object.keys(errors)[0] === 'location.label' ? 'issue-location' : Object.keys(errors)[0] === 'location.latitude' ? 'latitude' : `issue-${Object.keys(errors)[0]}`)?.focus(); return; }
    const body = new FormData();
    body.set('clientRequestId', requestId.current); body.set('title', form.title.trim()); body.set('description', form.description.trim()); body.set('category', form.category);
    body.set('location', JSON.stringify({ label: form.label.trim(), latitude, longitude, source, accuracyMeters: accuracy }));
    images.forEach(file => body.append('images', file)); if (video) body.append('video', video);
    inFlight.current = true; setSubmitting(true);
    try {
      const result = await api<{ complaint: Complaint }>('/complaints', { method: 'POST', body, timeoutMs: 90000 });
      toast(`Complaint #${result.complaint.complaintId} submitted successfully.`);
      navigate(`/citizen/complaints/${result.complaint.complaintId}/analysis`, { replace: true, state: { submitted: true } });
    } catch (failure) {
      setError((failure as Error).message);
      if (failure instanceof ApiError) setFieldErrors(Object.fromEntries(failure.errors.map(item => [item.field, item.message])));
    } finally { inFlight.current = false; if (mounted.current) setSubmitting(false); }
  }
  const fieldError = (field: string) => fieldErrors[field] ? <span className="field-error" id={`error-${field}`}>{fieldErrors[field]}</span> : null;
  return <>
    <Link to="/citizen/complaints" className="back-link report-back"><ArrowLeft size={15} />Back to my complaints</Link>
    <div className="page-title"><div><span className="eyebrow muted">A SMALL STEP TOWARD A BETTER COMMUNITY</span><h1>Report an issue<span className="title-period">.</span></h1><p>Bring the concern into focus. We’ll keep a clear record.</p></div><span className="secure-report"><LockKeyhole size={15} />Public report</span></div>
    <form onSubmit={submit} noValidate className="report-layout" aria-label="Report a civic issue"><fieldset disabled={submitting} className="report-fields">
      <section className="panel report-section"><div className="report-section-heading"><span>01</span><div><h2>Tell us what’s happening.</h2><p>A clear description helps others understand the issue.</p></div><Paperclip size={19} /></div><div className="report-section-body">
        <div className="form-field"><label htmlFor="issue-title">Title <span>Required</span></label><input id="issue-title" value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} placeholder="e.g. Large pothole near the Sector 21 market" maxLength={120} aria-invalid={!!fieldErrors.title} aria-describedby="error-title" required />{fieldError('title')}</div>
        <div className="form-field"><label htmlFor="issue-description">Description <span>Required</span></label><textarea id="issue-description" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="What is the issue? When did you notice it? Include details that would help someone find and understand it." maxLength={5000} rows={5} aria-invalid={!!fieldErrors.description} aria-describedby="error-description" required /><div className="field-bottom"><span>At least 20 characters. Be specific about what you observed.</span><span>{form.description.length}/5000</span></div>{fieldError('description')}</div>
        <div className="form-field"><label htmlFor="issue-category">Category <span>Optional</span></label><select id="issue-category" value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}><option value="">Not sure / leave uncategorized</option>{CATEGORIES.map(category => <option key={category}>{category}</option>)}</select><span className="field-help">Choose a category if you know it. Prototype text analysis will suggest a category and preserve your selection.</span>{fieldError('category')}</div>
      </div></section>
      <section className="panel report-section"><div className="report-section-heading"><span>02</span><div><h2>Add a little perspective.</h2><p>Photos and a short video can make the concern clearer.</p></div><Camera size={19} /></div><div className="report-section-body">
        <label className="image-dropzone" onDragOver={event => { event.preventDefault(); }} onDrop={event => { event.preventDefault(); if (!submitting) addImages(Array.from(event.dataTransfer.files)); }}><input type="file" accept="image/jpeg,image/png,image/webp" multiple aria-label="Upload images" onChange={event => { addImages(Array.from(event.target.files || [])); event.target.value = ''; }} /><span className="feature-icon purple"><ImagePlus size={25} /></span><strong>Drop your photos here, or choose files</strong><span>JPEG, PNG, WebP · Up to 3 images · 5 MB each</span></label>
        {images.length > 0 && <div className="image-previews">{images.map((file, index) => <FilePreview key={`${file.name}-${file.lastModified}-${index}`} file={file} remove={() => setImages(current => current.filter((_, i) => i !== index))} />)}</div>}
        <div className="additional-evidence"><label className="video-upload"><Video size={19} /><div><strong>{video ? 'Replace video' : 'Add a video'}</strong><span>Optional · MP4 / WebM · 20 MB max</span></div><input type="file" accept="video/mp4,video/webm" aria-label="Upload video" onChange={event => { addVideo(event.target.files?.[0]); event.target.value = ''; }} /><ArrowRight size={16} /></label><div className="voice-placeholder"><Mic size={18} /><span>Voice notes</span><small>Planned</small></div></div>
        {video && <FilePreview file={video} remove={() => setVideo(null)} />}
        {fileError && <div className="form-error" role="alert">{fileError}</div>}
      </div></section>
      <section className="panel report-section"><div className="report-section-heading"><span>03</span><div><h2>Put the concern on the map.</h2><p>Choose the issue’s location, which may differ from where you are.</p></div><MapPin size={19} /></div><div className="report-section-body">
        <div className="form-field"><label htmlFor="issue-location">Location / landmark <span>Required</span></label><input id="issue-location" value={form.label} onChange={event => setForm({ ...form, label: event.target.value })} placeholder="Street, sector, and a nearby landmark" maxLength={180} aria-invalid={!!fieldErrors['location.label']} aria-describedby="error-location.label" required />{fieldError('location.label')}</div>
        <div className="location-actions"><button type="button" className="btn btn-secondary btn-small" disabled={locating} onClick={locate}>{locating ? <Loader2 className="spin" size={16} /> : <Crosshair size={16} />}{locating ? 'Finding location…' : 'Use my current location'}</button><span>Or choose location manually below</span></div>
        {locationMessage && <p className="location-message" role="status">{locationMessage}</p>}
        <LocationMap value={validLocation ? { latitude, longitude } : undefined} onSelect={point => { setPoint(point, 'MAP'); setLocationMessage('Map location selected. Check the landmark and coordinates before submitting.'); }} disabled={submitting} />
        {!validLocation && <p className="field-help">The map starts in Faridabad. Select a pin or enter coordinates to confirm the actual location.</p>}
        <div className="coordinates-fields"><div className="form-field"><label htmlFor="latitude">Latitude</label><input id="latitude" type="number" min="-90" max="90" step="any" value={form.latitude} placeholder="e.g. 28.4089" onChange={event => { setForm({ ...form, latitude: event.target.value }); setSource('MANUAL'); setAccuracy(null); }} aria-invalid={!!fieldErrors['location.latitude']} required /></div><div className="form-field"><label htmlFor="longitude">Longitude</label><input id="longitude" type="number" min="-180" max="180" step="any" value={form.longitude} placeholder="e.g. 77.3178" onChange={event => { setForm({ ...form, longitude: event.target.value }); setSource('MANUAL'); setAccuracy(null); }} aria-invalid={!!fieldErrors['location.longitude']} required /></div></div>{fieldError('location.latitude')}{fieldError('location.longitude')}
        {validLocation && <p className="location-confirmed"><Check size={15} />Location selected {source === 'GPS' ? 'using GPS' : source === 'MAP' ? 'on the map' : 'using coordinates'}</p>}
      </div></section>
      {error && <div className="form-error submission-error" role="alert"><strong>Your report could not be confirmed.</strong><p>{error}</p><span>Your form and selected files are still here. You can retry safely.</span></div>}
      <div className="report-submit"><div><LockKeyhole size={18} /><p>Submitting as <strong>{user!.name}</strong><span>Your name, location, description and original uploads are public.</span></p></div><button type="submit" className="btn btn-primary">{submitting ? <><Loader2 className="spin" size={17} />Saving complaint…</> : <>Submit issue <ArrowRight size={17} /></>}</button></div>
    </fieldset><aside className="report-help"><section className="panel"><span className="feature-icon purple"><CircleHelp size={23} /></span><h2>A useful report makes a difference.</h2><ul><li><Check size={15} /><span>Describe one issue at a time.</span></li><li><Check size={15} /><span>Add a clear photo if you have one.</span></li><li><Check size={15} /><span>Pin the exact location and add a landmark.</span></li><li><Check size={15} /><span>Review your details before submitting.</span></li></ul><div className="report-receipt-note"><ClipboardIcon /><p>You’ll receive a complaint ID and a saved record that you can revisit anytime.</p></div></section><p className="prototype-note">Your report is saved first, then analyzed for issue type, urgency, department, and possible duplicates. An administrator assigns field work and verifies the submitted resolution.</p></aside></form>
  </>;
}

function ClipboardIcon() { return <Paperclip size={18} />; }
