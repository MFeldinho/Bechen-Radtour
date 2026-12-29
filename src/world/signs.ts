export const STREET_SIGN_BOTTOM_M = 2.2;

export function streetSignPoleHeight(boardHeight: number): number {
  return STREET_SIGN_BOTTOM_M + boardHeight;
}
