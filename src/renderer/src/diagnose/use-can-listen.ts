import { useEffect, useState } from 'react';

/** Whether this build can listen on the wired port; asked once and kept for the session. */
let canListen: boolean | undefined;

/** True once the main process has said this build can listen on the wired port: the switch port tool is offered only then. */
export function useCanListen(): boolean {
  const [listens, setListens] = useState(canListen ?? false);
  useEffect(() => {
    if (canListen !== undefined) return;
    void window.api.diagnose.switchPortStatus().then(
      (status) => {
        canListen = status.supported;
        setListens(status.supported);
      },
      () => undefined,
    );
  }, []);
  return listens;
}
