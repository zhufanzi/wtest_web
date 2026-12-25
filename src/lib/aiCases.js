import { toPlatformCases } from './testgenMap.js';
import { normalizeCaseForWrite } from './formatSpec.js';

/** AI 生成结果统一使用任务需求标题，并剔除步骤和预期均为空的条目。 */
export function buildUsableCases(items, requirementTitle) {
  const mapped = toPlatformCases(items).map(c => normalizeCaseForWrite({
    ...c,
    req: requirementTitle ?? '',
  }));
  const usable = mapped.filter(c => c.steps || c.expected);
  return { usable, dropped: mapped.length - usable.length };
}
