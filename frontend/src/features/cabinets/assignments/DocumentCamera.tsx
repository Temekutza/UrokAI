import { useEffect, useRef, useState } from 'react';
import { OutlineIcon } from '../../../shared/OutlineIcon';
import styles from './StudentAssignmentsPage.module.css';

type CameraTrackCapabilities = MediaTrackCapabilities & { torch?: boolean };
type CameraTrackConstraintSet = MediaTrackConstraintSet & { torch?: boolean };

export function DocumentCamera({ pageCount, onCapture, onGallery, onClose }: {
  pageCount: number;
  onCapture: (file: File) => void;
  onGallery: (files: FileList | null) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const fallback = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [message, setMessage] = useState('Поместите страницу в рамку');
  const [ready, setReady] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torch, setTorch] = useState(false);

  const stop = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  };

  useEffect(() => {
    let active = true;
    const open = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setMessage('Встроенная камера недоступна. Откройте системную камеру.');
        return;
      }
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 2560 },
            height: { ideal: 1920 },
          },
        });
        if (!active) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream.current = media;
        const track = media.getVideoTracks()[0];
        setTorchAvailable(Boolean((track?.getCapabilities() as CameraTrackCapabilities | undefined)?.torch));
        if (video.current) {
          video.current.srcObject = media;
          await video.current.play();
          setReady(true);
        }
      } catch (error) {
        const denied = error instanceof DOMException && error.name === 'NotAllowedError';
        setMessage(denied
          ? 'Доступ к камере запрещён. Разрешите его в браузере или откройте системную камеру.'
          : 'Камера недоступна или занята. Можно открыть системную камеру.');
      }
    };
    void open();
    const visibility = () => {
      if (document.visibilityState === 'hidden') {
        stop();
        setReady(false);
        setMessage('Камера остановлена. Откройте системную камеру или закройте сканер.');
      }
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', visibility);
      stop();
    };
  }, []);

  const capture = () => {
    const source = video.current;
    if (!source || !ready || !source.videoWidth || !source.videoHeight) {
      fallback.current?.click();
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = source.videoWidth;
    canvas.height = source.videoHeight;
    canvas.getContext('2d')?.drawImage(source, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) {
        setMessage('Снимок не получился. Попробуйте ещё раз.');
        return;
      }
      onCapture(new File([blob], `page-${pageCount + 1}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      }));
    }, 'image/jpeg', 0.96);
  };

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torch;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as CameraTrackConstraintSet] });
      setTorch(next);
    } catch {
      setMessage('Вспышка недоступна на этом устройстве');
    }
  };

  return <section className={styles.camera} role="dialog" aria-modal="true" aria-label="Сфотографировать работу">
    <header className={styles.camera__header}>
      <button type="button" onClick={onClose} aria-label="Закрыть камеру"><OutlineIcon name="close" size={24} /></button>
      <strong>Сфотографировать работу</strong>
      {torchAvailable
        ? <button type="button" onClick={() => void toggleTorch()} aria-pressed={torch}>Вспышка</button>
        : <span />}
    </header>
    <div className={styles.camera__preview}>
      <video ref={video} autoPlay muted playsInline />
      <div className={styles.camera__shade} aria-hidden="true">
        <div className={styles.camera__frame}><i /><i /><i /><i /></div>
      </div>
      <p role="status">{message}</p>
    </div>
    <footer className={styles.camera__footer}>
      <button type="button" onClick={() => gallery.current?.click()}>
        <OutlineIcon name="folder" size={22} /><span>Галерея</span>
      </button>
      <button type="button" className={styles.camera__capture} onClick={capture}
        aria-label={ready ? 'Сделать снимок' : 'Открыть системную камеру'} />
      <span>{pageCount} стр.</span>
    </footer>
    <input ref={gallery} hidden type="file" accept="image/*" multiple onChange={(event) => {
      onGallery(event.currentTarget.files);
      event.currentTarget.value = '';
    }} />
    <input ref={fallback} hidden type="file" accept="image/*" capture="environment" onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      if (file) onCapture(file);
      event.currentTarget.value = '';
    }} />
  </section>;
}
