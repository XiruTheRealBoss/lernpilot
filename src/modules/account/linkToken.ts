import { useEffect, useRef, useState } from 'react';

// Reads only the token's own characters, so a full stop copied along with the link does no harm.
const tokenFromLink = () => /(?:^#|&)token=([A-Za-z0-9_-]{20,256})/.exec(window.location.hash)?.[1] ?? '';

/** The single-use token of an e-mail link, kept out of the address bar and the browser history. */
export function useLinkToken(onNewLink: () => void) {
  const [token, setToken] = useState(tokenFromLink);
  const newLink = useRef(onNewLink);
  useEffect(() => { newLink.current = onNewLink; });
  useEffect(() => {
    const takeToken = () => {
      const next = tokenFromLink();
      if (next) { setToken(next); newLink.current(); }
      if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
    };
    takeToken();
    // A second link opened in this tab changes only the fragment, without loading the page again.
    window.addEventListener('hashchange', takeToken);
    return () => window.removeEventListener('hashchange', takeToken);
  }, []);
  return [token, setToken] as const;
}
