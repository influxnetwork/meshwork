import { reportedIdentity } from '@shared/device-details';
import type { Asset } from '@shared/types';
import { Copyable } from '../ui';

/** What a device told the identify phase: the model and maker it reports, its web page, certificate and SSH greeting. */
export function ObservedRows({ asset }: { asset: Asset }) {
  const o = asset.observed;
  if (!o) return null;
  const id = reportedIdentity(o);
  const page = o['http.title']?.[0];
  return (
    <>
      {id?.model && (
        <>
          <dt>Model</dt>
          <dd>
            <Copyable value={id.model} label="model" /> <span className="muted">· {id.source}</span>
          </dd>
        </>
      )}
      {id?.manufacturer && (
        <>
          <dt>Maker</dt>
          <dd>{id.manufacturer}</dd>
        </>
      )}
      {page && (
        <>
          <dt>Web page</dt>
          <dd className="gear-descr" title={page}>
            {page}
          </dd>
        </>
      )}
      {o['tls.subject']?.[0] && (
        <>
          <dt>Certificate</dt>
          <dd className="gear-descr mono" title={o['tls.subject'][0]}>
            {o['tls.subject'][0]}
          </dd>
        </>
      )}
      {o.ssh?.[0] && (
        <>
          <dt>SSH</dt>
          <dd className="mono">{o.ssh[0]}</dd>
        </>
      )}
      {o.services?.length ? (
        <>
          <dt>Announces</dt>
          <dd className="gear-descr" title={o.services.join(', ')}>
            {o.services.join(', ')}
          </dd>
        </>
      ) : null}
    </>
  );
}
