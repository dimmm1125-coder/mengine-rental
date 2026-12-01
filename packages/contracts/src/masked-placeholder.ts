const PURE_STARS = /^\*+$/;
const BANK_MASK = /^\*{4} \*{4} \*{4} .{4}$/;
/** 长号前 3 后 4，短号前 2 后 2。兼容旧掩码的 UTF-16 码元和新掩码的 Unicode 码点，并匹配可见段保留的换行。 */
const LEGACY_PHONE_MASK = /^(?:.{3}\*{4}.{4}|.{2}\*{4}.{2})$/s;
const PHONE_MASK = new RegExp(LEGACY_PHONE_MASK.source, 'su');
/** 电话字段也拒绝证件及银行卡占位。去掉空白和格式字符后，四星两侧的可见段可能缩短，卡号的三组四星会连在一起。 */
const NORMALIZED_PHONE_MASK = /^(?:.{0,4}\*{4}|\*{12}).{0,4}$/su;
/** 与合同 / 登记服务里的证件掩码同形：不少于 8 位时为前 4 + 四星 + 末 4。 */
const ID_CARD_MASK = /^.{4}\*{4}.{4}$/;
/** maskPersonName：多于 1 个字时为首字加若干星。单字姓名的产出是单独一颗星，已由纯星规则覆盖。 */
const NAME_MASK = /^[^*\s]\*+$/;
const INVISIBLE_CONTACT_CHARACTER = /[\p{White_Space}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
const INVISIBLE_CONTACT_CHARACTERS = new RegExp(INVISIBLE_CONTACT_CHARACTER.source, 'gu');

function matchesMaskedPlaceholder(value: string, normalizedPhone: boolean): boolean {
  return (
    PURE_STARS.test(value) ||
    BANK_MASK.test(value) ||
    (normalizedPhone && NORMALIZED_PHONE_MASK.test(value)) ||
    LEGACY_PHONE_MASK.test(value) ||
    PHONE_MASK.test(value) ||
    ID_CARD_MASK.test(value) ||
    NAME_MASK.test(value)
  );
}

/** 更新接口按展示侧的 trim 规则识别掩码，同时兼容首尾空白占据可见位的原串。 */
export function isMaskedPlaceholder(value: unknown, options?: { normalizedPhone?: boolean }): boolean {
  if (typeof value !== 'string' || value.length === 0) return false;
  const trimmed = value.trim();
  const normalizedPhone = options?.normalizedPhone === true;
  return matchesMaskedPlaceholder(trimmed, normalizedPhone) ||
    (trimmed !== value && matchesMaskedPlaceholder(value, normalizedPhone));
}

/** 编辑时拒绝旧写入规则仍会保留的不可见字符，允许普通空格作为内部分隔符。 */
export function hasUnsupportedContactUpdateCharacters(storageValue: string): boolean {
  return storageValue !== storageValue.trim() ||
    INVISIBLE_CONTACT_CHARACTER.test(storageValue.replaceAll(' ', ''));
}

/** 可见字符仅用于识别空白和掩码。编辑额外检查实际会写入的值，写入规范化由 #116 跟进。 */
export function phoneWriteError(value: string, storageValue?: string): string | undefined {
  const visible = value.replace(INVISIBLE_CONTACT_CHARACTERS, '');
  if (visible === '') return '联系电话不能只包含空白字符';
  if (isMaskedPlaceholder(visible, { normalizedPhone: true })) {
    return '联系电话为脱敏占位，不能写回；请填写完整号码';
  }
  if (storageValue !== undefined && hasUnsupportedContactUpdateCharacters(storageValue)) {
    return '联系电话含不支持的空白或不可见字符，请重新输入';
  }
}
