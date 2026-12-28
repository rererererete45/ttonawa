export type StoreErrorCode =
  /** 설정이 비었거나 탭이 아직 없음 */
  | "not_initialized"
  /** 해당 ID가 없음 */
  | "not_found"
  /** 시트의 모양이 명세서와 다름. 직접 고쳐야 한다 */
  | "corrupt_data"
  /** 인증이나 권한 문제 */
  | "access_denied"
  /** 잠시 뒤 다시 하면 될 수 있음. 저장되지 않았다 */
  | "unavailable"
  /** 저장됐는지 알 수 없음. 다시 시도하기 전에 확인해야 한다 */
  | "write_unknown";

/**
 * 저장소가 내는 오류. 메시지에 키, 토큰, 이메일, 저장된 내용을 넣지 않는다.
 * 원래 오류도 cause로 붙이지 않는다. 로그에 함께 찍힐 수 있기 때문이다.
 */
export class StoreError extends Error {
  constructor(
    readonly code: StoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "StoreError";
  }
}
