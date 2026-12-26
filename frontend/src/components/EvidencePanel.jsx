import { useEffect, useState } from 'react';
import { getErrorMessage, getFieldErrors } from '../api/client';
import { reportsApi } from '../api/endpoints';
import { useNotify } from '../hooks/useNotify';
import { formatBytes, formatDate, plural } from '../utils/format';
import ConfirmationModal from './ConfirmationModal';
import EvidenceUploader from './EvidenceUploader';

/** The files of a report. Pictures open in front of the page, a PDF opens in a new tab. */
export default function EvidencePanel({ report, canUpload, onUploaded }) {
  const notify = useNotify();
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(null); // id of the file that is being loaded
  const [picture, setPicture] = useState(null); // { name, url }

  useEffect(() => () => picture && URL.revokeObjectURL(picture.url), [picture]);

  const open = async (e) => {
    setOpening(e.id);
    try {
      const url = URL.createObjectURL(await reportsApi.downloadEvidence(report.id, e.id));
      if (e.mimeType === 'application/pdf') {
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        setPicture({ name: e.originalName, url });
      }
    } catch {
      /* toast from API layer */
    } finally {
      setOpening(null);
    }
  };

  const upload = async () => {
    setBusy(true);
    let ok = 0;
    const refused = [];
    for (const f of files) {
      try {
        await reportsApi.uploadEvidence(report.id, f);
        ok += 1;
      } catch (err) {
        // The API layer reports 403, 409 and server errors. A refused file (400, 413) needs its own message.
        if ([400, 413].includes(err.response?.status)) refused.push(`${f.name}: ${getFieldErrors(err).file ?? getErrorMessage(err)}`);
      }
    }
    setBusy(false);
    setFiles([]);
    if (ok) notify.success(`${ok} file${ok > 1 ? 's' : ''} attached.`);
    if (refused.length) notify.error(`Not attached: ${refused.join('; ')}`);
    onUploaded();
  };

  return (
    <section className="panel mb-4" aria-labelledby="evidence-title">
      <div className="panel-head"><h2 id="evidence-title">Evidence</h2><span className="small text-muted-strong">{plural(report.evidence.length, 'file')}</span></div>
      <div className="panel-body">
        {report.evidence.length === 0 ? (
          <p className="small text-muted-strong">No files attached.</p>
        ) : (
          <ul className="file-list mb-3">
            {report.evidence.map((e) => (
              <li key={e.id}>
                <span className="thumb">
                  {opening === e.id ? <span className="spinner-border spinner-border-sm" aria-hidden="true" /> : <i className={`bi bi-file-earmark-${e.mimeType === 'application/pdf' ? 'pdf' : 'image'}`} aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-grow-1">
                  <span className="d-block text-truncate">{e.originalName}</span>
                  <span className="small text-muted-strong">{formatBytes(e.sizeBytes)}, {formatDate(e.createdAt)}, {e.uploadedBy?.fullName ?? e.uploadedBy?.label}</span>
                </span>
                <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => open(e)} disabled={opening === e.id}>
                  Open<span className="visually-hidden"> {e.originalName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {canUpload && (
          <>
            <EvidenceUploader files={files} onChange={setFiles} disabled={busy} />
            {files.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={upload} disabled={busy}>
                {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
                Upload {plural(files.length, 'file')}
              </button>
            )}
          </>
        )}
      </div>
      <ConfirmationModal show={!!picture} wide title={picture?.name} onCancel={() => setPicture(null)}>
        <img className="lightbox-img" src={picture?.url} alt={`Evidence file ${picture?.name}`} />
      </ConfirmationModal>
    </section>
  );
}
