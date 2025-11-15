export interface Episode {
  metadata: Metadata;
  streams: Stream[];
  frameList: Frame[];
  captions: Caption[];
}

export interface Metadata {
  title: string;
  duration: number;
  preview: string;
}

export interface Stream {
  sources: Sources;
  content: string;
  type: string;
  role?: string;
}

export interface Sources {
  mp4: VideoSource[];
  hls: VideoSource[];
}

export interface VideoSource {
  src: string;
  mimetype: string;
  res: Resolution;
  master: boolean;
  isLiveStream: boolean;
}

export interface Resolution {
  w: number;
  h: number;
}

export interface Frame {
  id: string;
  mimetype: string;
  time: number;
  url: string;
  thumb: string;
}

export interface Caption {
  lang: string;
  text: string;
  format: string;
  url: string;
}