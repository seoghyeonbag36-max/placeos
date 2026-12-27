/** 앱이 실제 사용하는 네이버 SDK 표면. 전체 SDK 구현이나 테스트 스텁의 대체가 아니다. */
export interface NaverLatLng { lat(): number; lng(): number }
export interface NaverPoint { x: number; y: number }
export interface NaverBounds {
  hasLatLng(point: NaverLatLng): boolean;
  getCenter?(): NaverLatLng;
}
export interface NaverMap {
  setCenter(point: NaverLatLng): void;
  panTo(point: NaverLatLng): void;
  /** 중심과 배율을 함께 옮긴다(가까우면 미끄러지듯) */
  morph?(point: NaverLatLng, zoom: number, transition?: { duration?: number }): void;
  panBy?(offset: NaverPoint): void;
  fitBounds(bounds: NaverBounds, padding?: { top: number; right: number; bottom: number; left: number }): void;
  getZoom(): number;
  setZoom(zoom: number): void;
  getBounds(): NaverBounds | null;
  getCenter(): NaverLatLng;
  getSize?(): { width: number; height: number };
  /** 지도가 들어앉은 칸 */
  getElement?(): HTMLElement;
  getProjection?(): { fromCoordToOffset(point: NaverLatLng): NaverPoint };
  setOptions(options: Record<string, unknown>): void;
  getCursor?(): string;
  setCursor?(cursor: string): void;
  /** 지도 유형(타일 한 벌)의 목록과 지금 쓰는 것 — `components/plan/splitNames.ts` 가 바탕을 바꿔 끼운다 */
  mapTypes?: NaverMapTypes;
  getMapTypeId?(): string;
  setMapTypeId?(id: string): void;
  refresh(): void;
  destroy(): void;
}
export interface NaverOverlay {
  setMap(map: NaverMap | null): void;
  setOptions(options: Record<string, unknown>): void;
}
/** 직접 그리는 오버레이의 바탕 클래스 — `onAdd` · `draw` · `onRemove` 를 채워 상속한다(components/plan/planLayer.ts). */
export interface NaverOverlayView {
  setMap(map: NaverMap | null): void;
  getPanes(): { overlayLayer: HTMLElement };
  getProjection(): { fromCoordToOffset(point: NaverLatLng): NaverPoint };
}
/** 타일 한 벌 — 안을 들여다보지 않고 SDK 에 그대로 넘긴다 */
export type NaverMapType = object;
export interface NaverMapTypes { set(id: string, type: NaverMapType): void }
/** 지도 위에 얹는 타일 한 벌 */
export interface NaverLayer { setMap(map: NaverMap | null): void; /** 타일이 놓이는 칸 */ getPaneElement?(): HTMLElement | null }
/** SDK가 반환하고 removeListener에 그대로 전달하는 불투명 핸들. */
export type NaverListener = object;
export interface NaverInfoWindow {
  setContent(content: string): void;
  open(map: NaverMap, position: NaverLatLng): void;
  close(): void;
}
export interface NaverPov { pan: number; tilt: number; fov: number }
/** 파노라마 이벤트: `init` · `pano_status` · `pano_changed` · `pov_changed` (`Event.addListener` 로 듣는다). */
export interface NaverPanorama {
  destroy?(): void;
  getPosition?(): NaverLatLng;
  getLocation?(): { panoId?: string; photodate?: string; address?: string; title?: string; coord?: NaverLatLng };
  getPov?(): NaverPov;
  getSize?(): { width: number; height: number };
  /** 좌표 → 그 좌표를 바라보는 시점. 층 라벨 투영의 방위에 쓴다. */
  getProjection?(): { fromCoordToPov(point: NaverLatLng): NaverPov };
  setPov(pov: NaverPov): void;
}
type OverlayConstructor = new (options: Record<string, unknown>) => NaverOverlay;
export interface NaverMaps {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => NaverMap;
  LatLng: new (lat: number, lng: number) => NaverLatLng;
  LatLngBounds: new (southWest: NaverLatLng, northEast: NaverLatLng) => NaverBounds;
  Point: new (x: number, y: number) => NaverPoint;
  Marker: OverlayConstructor;
  Polygon: OverlayConstructor;
  Circle: OverlayConstructor;
  Polyline: OverlayConstructor;
  Rectangle: OverlayConstructor;
  InfoWindow: new (options: Record<string, unknown>) => NaverInfoWindow;
  OverlayView?: new () => NaverOverlayView;
  MapTypeRegistry?: new (types: Record<string, NaverMapType>, first: string) => NaverMapTypes;
  Layer?: new (name: string, types: NaverMapTypes) => NaverLayer;
  /** 네이버 타일을 겹(배경 · 도로 · 노선 · 이름 …)으로 골라 받는다 */
  NaverStyleMapTypeOptions?: { getNormalMap(options: { overlayType: string }): NaverMapType };
  Panorama?: new (element: HTMLElement, options: Record<string, unknown>) => NaverPanorama;
  Event: {
    addListener<T extends unknown[]>(target: object, event: string, handler: (...args: T) => void): NaverListener;
    removeListener(listener: NaverListener): void;
  };
}
export interface NaverSDK { maps: NaverMaps }
