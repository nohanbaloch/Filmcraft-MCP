export type ProjectFormat = "feature" | "short" | "series_episode" | "commercial" | "documentary";
export type CharacterRole = "lead" | "supporting" | "minor" | "extra";
export type IntExt = "INT" | "EXT" | "INT/EXT";
export type SceneStatus = "draft" | "locked" | "shot";

export type ShotSize =
  | "ECU"
  | "CU"
  | "MCU"
  | "MS"
  | "MLS"
  | "LS"
  | "ELS"
  | "OTS"
  | "POV"
  | "TWO_SHOT"
  | "INSERT";

export type CameraAngle =
  | "eye_level"
  | "high"
  | "low"
  | "dutch"
  | "birds_eye"
  | "worms_eye";

export type CameraMovement =
  | "static"
  | "pan"
  | "tilt"
  | "dolly"
  | "track"
  | "crane"
  | "handheld"
  | "steadicam"
  | "drone";

export type ShotStatus = "planned" | "setup" | "completed";

export interface Character {
  id: string;
  name: string;
  role: CharacterRole;
  description: string;
  arc?: string;
  castActor?: string;
  wardrobeNotes?: string;
}

export interface Location {
  id: string;
  name: string;
  intExt: IntExt;
  timeOfDayDefault: string;
  address?: string;
  notes?: string;
  permitsRequired?: boolean;
}

export interface Scene {
  id: string;
  sceneNumber: string;
  slugline: string;
  intExt: IntExt;
  locationId?: string;
  locationName: string;
  timeOfDay: string;
  summary: string;
  scriptContent: string;
  pageCountEighths: number;
  characters: string[];
  props: string[];
  wardrobe: string[];
  vfxSfxNotes: string[];
  status: SceneStatus;
}

export interface Shot {
  id: string;
  sceneId: string;
  shotNumber: string;
  shotSize: ShotSize;
  cameraAngle: CameraAngle;
  cameraMovement: CameraMovement;
  lensMm?: number;
  description: string;
  durationSeconds: number;
  audioNotes?: string;
  lightingNotes?: string;
  status: ShotStatus;
}

export interface CrewCall {
  role: string;
  name: string;
  callTime: string;
}

export interface CastCall {
  characterName: string;
  actorName?: string;
  callTime: string;
  makeupTime?: string;
  onSetTime?: string;
}

export interface CallSheet {
  id: string;
  shootDate: string;
  dayNumber: number;
  title: string;
  generalCallTime: string;
  locationId?: string;
  locationName: string;
  weatherNotes?: string;
  hospitalInfo?: string;
  sceneIds: string[];
  crewCalls: CrewCall[];
  castCalls: CastCall[];
  notes?: string;
}

export interface FilmProject {
  id: string;
  title: string;
  logline: string;
  genre: string;
  format: ProjectFormat;
  aspectRatio: string;
  targetRuntimeMinutes?: number;
  createdAt: string;
  updatedAt: string;
  characters: Character[];
  locations: Location[];
  scenes: Scene[];
  shots: Shot[];
  callSheets: CallSheet[];
}

export interface ProjectSummaryMeta {
  id: string;
  title: string;
  format: ProjectFormat;
  genre: string;
  updatedAt: string;
  sceneCount: number;
  shotCount: number;
}
