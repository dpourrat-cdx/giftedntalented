// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { toggleSound, play, stopSound } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/sound.js";

afterEach(()=>vi.unstubAllGlobals());
describe("local sound cues",()=>{
  it("starts muted, uses distinct envelopes, cancels voices and never plays in the background",()=>{
    const voices:any[]=[];
    class Audio {
      currentTime=2;
      resume=vi.fn().mockResolvedValue(undefined);
      createOscillator(){
        const o={type:"",frequency:{value:0,setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},
          stop:vi.fn(),start:vi.fn(),connect:(destination:any)=>destination};
        voices.push(o);
        return o;
      }
      createGain(){
        return {gain:{setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},
          connect:vi.fn()};
      }
    }
    vi.stubGlobal("AudioContext",Audio);
    play([330]);expect(voices).toHaveLength(0);
    expect(toggleSound()).toBe(true);
    play([330,440]);
    expect(voices[1].start).toHaveBeenCalledWith(2.13);
    expect(voices[0].frequency.value).toBe(330);
    voices[0].onended();
    play([349],.1,"triangle");
    expect(voices[0].stop).toHaveBeenCalledTimes(1);
    expect(voices[1].stop).toHaveBeenCalledTimes(2);
    expect(voices[2].frequency.exponentialRampToValueAtTime).toHaveBeenCalled();
    vi.spyOn(document,"hidden","get").mockReturnValueOnce(true);
    play([400]);
    expect(voices).toHaveLength(3);
    for (const [profile,shape,target] of [
      ["marimba","sine",.98],["drum","sine",.34],
      ["harp","triangle",1.012],["concertina","square",1.055],
      ["silk","triangle",1.025],["spring","sine",1.5],
      ["tick","square",.6],["pulse","sawtooth",.5]
    ] as const) {
      play([400,480],.13,profile);
      const last=voices.at(-1);
      expect(last.type).toBe(shape);
      expect(last.frequency.setValueAtTime).toHaveBeenCalledWith(480,2.13);
      expect(last.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(480*target,expect.any(Number));
    }
    expect(toggleSound()).toBe(false);
    stopSound();
    expect(voices[2].stop).toHaveBeenCalledTimes(2);
    play([500]);
    expect(voices).toHaveLength(19);
  });
});

it("plays a local chapter cue only on opt-in and discards a decode completed after leaving",async()=>{
  vi.resetModules();
  const {playCue,stopSound,toggleSound}=await import("../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/sound.js");
  const buffer={duration:.5};
  const started=vi.fn(),stopped=vi.fn();
  const decode=vi.fn().mockResolvedValue(buffer);
  const player={buffer:null,connect:vi.fn(),start:started,stop:stopped,onended:()=>{}};
  vi.stubGlobal("AudioContext",class {
    resume=vi.fn().mockResolvedValue(undefined);
    decodeAudioData=decode;
    createBufferSource=()=>player;
  });
  const fetchCue=vi.fn().mockImplementation(async()=>new Response("cue"));
  vi.stubGlobal("fetch",fetchCue);
  const story={id:"two-skies",route:[[1,1]],melody:[320],wave:"pulse"};
  await playCue(story,0);
  expect(fetchCue).not.toHaveBeenCalled();
  expect(toggleSound()).toBe(true);
  await playCue(story,0);
  expect(fetchCue.mock.calls[0][0]).toMatch(/two-skies\/sound\/cue-1\.wav$/);
  expect(player.buffer).toBe(buffer);
  expect(started).toHaveBeenCalledTimes(1);
  let release:(b:typeof buffer)=>void;
  decode.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  const pending=playCue(story,8);
  await vi.waitFor(()=>expect(decode).toHaveBeenCalledTimes(2));
  expect(fetchCue.mock.calls[1][0]).toMatch(/two-skies\/sound\/motif\.wav$/);
  stopSound();
  release!(buffer);
  await pending;
  expect(stopped).toHaveBeenCalledTimes(1);
  expect(started).toHaveBeenCalledTimes(1);
  expect(toggleSound()).toBe(false);
});
