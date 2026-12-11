import { useEffect, useRef } from 'react';
import { mountBooks } from './mountBooks';

interface OriginalBooksProps {
  className?: string;
  onReady: () => void;
  onError: () => void;
}

export default function OriginalBooks({ className, onReady, onError }: OriginalBooksProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const callbacks = useRef({ onReady, onError });

  useEffect(() => {
    callbacks.current = { onReady, onError };
  }, [onReady, onError]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;

    try {
      return mountBooks(element, () => callbacks.current.onReady(), () => callbacks.current.onError());
    } catch {
      callbacks.current.onError();
    }
  }, []);

  return <canvas ref={canvas} className={className} aria-hidden="true" data-lp-three-books="" />;
}
