import { useEffect, useRef, useState } from 'react';

type Handler = (...args: never[]) => void;

/** The same object on every render, always running the latest functions. Message rows then redraw only for their own message. */
export function useStableHandlers<THandlers extends { [key in keyof THandlers]: Handler }>(handlers: THandlers): THandlers {
  const latestRef = useRef(handlers);
  useEffect(() => { latestRef.current = handlers; });
  const [stable] = useState(() => {
    const names = Object.keys(handlers) as (keyof THandlers)[];
    return Object.fromEntries(names.map((name) => [name, (...args: never[]) => latestRef.current[name](...args)])) as THandlers;
  });
  return stable;
}
