// apps/web/components/patient-portal/useVoiceRecorder.ts
//
// Hold-to-talk recording for the portal composer: the browser's MediaRecorder, in a format the
// browser can make (Opus in WebM or Ogg; AAC in MP4 on Safari). The microphone is asked for on
// the first press; a press released before recording began records nothing.
"use client"

import { useCallback, useEffect, useRef, useState } from "react"

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4", "audio/aac"]

export interface VoiceNote {
  blob: Blob
  durationSec: number
  /** The base content type, without codec parameters. */
  type: string
}

export type RecorderState = "idle" | "starting" | "recording"

export function voiceRecordingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia
  )
}

export function useVoiceRecorder() {
  const [state, setState] = useState<RecorderState>("idle")
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const startedAt = useRef(0)
  const wanted = useRef(false)

  const release = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    recorder.current = null
    chunks.current = []
  }, [])

  useEffect(() => release, [release])

  /** Starts recording; false when the microphone isn't available or was refused. */
  const start = useCallback(async (): Promise<boolean> => {
    if (!voiceRecordingSupported() || recorder.current) return false
    wanted.current = true
    setState("starting")
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setState("idle")
      wanted.current = false
      return false
    }
    if (!wanted.current) {
      // Let go while the browser was asking: nothing to record.
      release()
      setState("idle")
      return true
    }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t))
    const rec = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined)
    chunks.current = []
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.current.push(e.data)
    }
    recorder.current = rec
    startedAt.current = Date.now()
    rec.start(250)
    setState("recording")
    return true
  }, [release])

  /** Stops and returns the note, or null when nothing (or under a second) was recorded. */
  const stop = useCallback(async (): Promise<VoiceNote | null> => {
    wanted.current = false
    const rec = recorder.current
    if (!rec) {
      setState("idle")
      return null
    }
    const durationSec = (Date.now() - startedAt.current) / 1000
    const done = new Promise<void>((resolve) => {
      rec.onstop = () => resolve()
    })
    if (rec.state !== "inactive") rec.stop()
    await done
    const type = (rec.mimeType || chunks.current[0]?.type || "audio/webm").split(";")[0]!.trim()
    const blob = new Blob(chunks.current, { type })
    release()
    setState("idle")
    if (durationSec < 1 || blob.size === 0) return null
    return { blob, durationSec, type }
  }, [release])

  const cancel = useCallback(() => {
    wanted.current = false
    const rec = recorder.current
    if (rec && rec.state !== "inactive") {
      rec.onstop = null
      rec.stop()
    }
    release()
    setState("idle")
  }, [release])

  return { state, start, stop, cancel }
}
