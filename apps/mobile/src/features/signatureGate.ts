/**
 * Когда подпись «есть» (#3131 В3а, DS §11 п.3): кнопка подтверждения подписи всегда активна;
 * нажатие без росчерка — не подтверждение, а ошибка под полем («Нужна подпись клиента»).
 */
/** короче — случайное касание, не подпись (было `d.length < 20` прямо в кнопке) */
export const SIGN_MIN = 20;

export type SignPress = "confirm" | "need" | "off";

/** что делает нажатие «Подтвердить подпись»: off — только просмотр / форма не готова, need — ошибка, confirm — отдать подпись */
export function signPress(d: string, opts: { readOnly?: boolean; disabled?: boolean } = {}): SignPress {
  if (opts.readOnly || opts.disabled) return "off";
  return d.length >= SIGN_MIN ? "confirm" : "need";
}
