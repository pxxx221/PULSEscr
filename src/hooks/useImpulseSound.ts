import { useEffect, useRef } from "react";

const sounds = {
  early: new URL("../sounds/early.wav", import.meta.url).href,
  strong: new URL("../sounds/strong.wav", import.meta.url).href,
};

type Sound = keyof typeof sounds;
type Playing = { kind: Sound; source: AudioBufferSourceNode; gain: GainNode };

export function useImpulseSound(enabled: boolean) {
  const context = useRef<AudioContext | null>(null);
  const buffers = useRef(new Map<Sound, AudioBuffer>());
  const playing = useRef<Playing | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    const Audio = window.AudioContext || (window as any).webkitAudioContext;
    if (!Audio) return;
    let ctx: AudioContext;
    try {
      ctx = new Audio();
    } catch (error) {
      console.warn("PULSE: звук недоступен", error);
      return;
    }
    context.current = ctx;
    const controller = new AbortController();

    async function load(kind: Sound) {
      try {
        const response = await fetch(sounds[kind], { signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        if (!controller.signal.aborted) buffers.current.set(kind, buffer);
      } catch (error) {
        if (!controller.signal.aborted) console.warn("PULSE: ошибка загрузки звука", kind, error);
      }
    }
    void load("early");
    void load("strong");

    const unlock = () => {
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    };
    window.addEventListener("click", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("click", unlock);
      window.removeEventListener("keydown", unlock);
      controller.abort();
      buffers.current.clear();
      playing.current = null;
      context.current = null;
      void ctx.close();
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      playing.current?.source.stop();
      playing.current = null;
    }
  }, [enabled]);

  return (change: number) => {
    const ctx = context.current;
    if (!enabledRef.current || !ctx || ctx.state !== "running") return;
    // Match the detector's tolerance at exactly ±3%.
    const kind = Math.abs(change) + 1e-9 >= 3 ? "strong" : "early";
    const buffer = buffers.current.get(kind);
    if (!buffer) return;

    // Several tickers can move in the same batch. Give the stronger alert priority.
    const active = playing.current;
    if (active) {
      if (active.kind === "strong" || kind === "early") return;
      active.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.003);
      active.source.stop(ctx.currentTime + 0.015);
    }

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    source.onended = () => {
      if (playing.current?.source === source) playing.current = null;
    };
    playing.current = { kind, source, gain };
    source.start();
  };
}
