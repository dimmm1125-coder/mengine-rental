/** 打开房间详情后从 URL 移除 openQftRoomId，避免 effect 重复触发 */
export function buildUrlWithoutOpenQftRoomId(pathname: string, searchParams: URLSearchParams): string {
  const params = new URLSearchParams(searchParams.toString());
  params.delete('openQftRoomId');
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}