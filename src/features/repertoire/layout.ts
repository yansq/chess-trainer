export const REPERTOIRE_LAYOUT_STORAGE_KEY = "chess-trainer-repertoire-layout";
export const DEFAULT_LEFT_WIDTH = 280;
export const DEFAULT_RIGHT_WIDTH = 220;
export const MIN_LEFT_WIDTH = 180;
export const MIN_RIGHT_WIDTH = 160;
export const MIN_CENTER_WIDTH = 240;
export const RESIZER_WIDTH = 12;

export interface RepertoireColumnWidths {
  left: number;
  right: number;
}

function defaultWidths(): RepertoireColumnWidths {
  return { left: DEFAULT_LEFT_WIDTH, right: DEFAULT_RIGHT_WIDTH };
}

function sideBudgetFor(containerWidth: number): number {
  const available = Math.max(0, containerWidth - 2 * RESIZER_WIDTH);
  return Math.max(0, Math.floor(available - MIN_CENTER_WIDTH));
}

export function clampRepertoireColumnWidths(
  widths: RepertoireColumnWidths,
  containerWidth: number,
): RepertoireColumnWidths {
  const rawLeft = Number.isFinite(widths.left)
    ? widths.left
    : DEFAULT_LEFT_WIDTH;
  const rawRight = Number.isFinite(widths.right)
    ? widths.right
    : DEFAULT_RIGHT_WIDTH;

  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return {
      left: Math.max(MIN_LEFT_WIDTH, Math.round(rawLeft)),
      right: Math.max(MIN_RIGHT_WIDTH, Math.round(rawRight)),
    };
  }

  const sideBudget = sideBudgetFor(containerWidth);
  if (sideBudget === 0) {
    return { left: 0, right: 0 };
  }

  const minSideSum = MIN_LEFT_WIDTH + MIN_RIGHT_WIDTH;
  if (sideBudget <= minSideSum) {
    const left = Math.round((sideBudget * MIN_LEFT_WIDTH) / minSideSum);
    return {
      left,
      right: Math.max(0, sideBudget - left),
    };
  }

  let left = Math.min(
    sideBudget - MIN_RIGHT_WIDTH,
    Math.max(MIN_LEFT_WIDTH, rawLeft),
  );
  let right = Math.min(
    sideBudget - MIN_LEFT_WIDTH,
    Math.max(MIN_RIGHT_WIDTH, rawRight),
  );

  if (left + right > sideBudget) {
    const excessBudget = sideBudget - minSideSum;
    const currentExcess = left - MIN_LEFT_WIDTH + (right - MIN_RIGHT_WIDTH);
    const scale = currentExcess > 0 ? excessBudget / currentExcess : 0;
    left = MIN_LEFT_WIDTH + (left - MIN_LEFT_WIDTH) * scale;
    right = MIN_RIGHT_WIDTH + (right - MIN_RIGHT_WIDTH) * scale;
  }

  let roundedLeft = Math.max(MIN_LEFT_WIDTH, Math.round(left));
  let roundedRight = Math.max(MIN_RIGHT_WIDTH, Math.round(right));

  while (roundedLeft + roundedRight > sideBudget) {
    if (
      roundedLeft > MIN_LEFT_WIDTH &&
      (roundedLeft - MIN_LEFT_WIDTH >= roundedRight - MIN_RIGHT_WIDTH ||
        roundedRight <= MIN_RIGHT_WIDTH)
    ) {
      roundedLeft -= 1;
    } else if (roundedRight > MIN_RIGHT_WIDTH) {
      roundedRight -= 1;
    } else {
      break;
    }
  }

  return { left: roundedLeft, right: roundedRight };
}

export function maxRepertoireColumnWidth(
  handle: "left" | "right",
  widths: RepertoireColumnWidths,
  containerWidth: number,
): number {
  const minWidth = handle === "left" ? MIN_LEFT_WIDTH : MIN_RIGHT_WIDTH;
  const currentWidth = handle === "left" ? widths.left : widths.right;
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return Math.max(minWidth, Math.round(currentWidth));
  }
  const sideBudget = sideBudgetFor(containerWidth);
  const otherWidth = handle === "left" ? widths.right : widths.left;
  if (sideBudget <= MIN_LEFT_WIDTH + MIN_RIGHT_WIDTH) {
    return Math.max(0, Math.round(currentWidth));
  }
  return Math.max(minWidth, sideBudget - Math.round(otherWidth));
}

export function resizeRepertoireColumn(
  widths: RepertoireColumnWidths,
  handle: "left" | "right",
  deltaX: number,
  containerWidth: number,
): RepertoireColumnWidths {
  const base = clampRepertoireColumnWidths(widths, containerWidth);
  const delta = Number.isFinite(deltaX) ? deltaX : 0;

  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return handle === "left"
      ? {
          left: Math.max(MIN_LEFT_WIDTH, Math.round(base.left + delta)),
          right: base.right,
        }
      : {
          left: base.left,
          right: Math.max(MIN_RIGHT_WIDTH, Math.round(base.right - delta)),
        };
  }

  if (sideBudgetFor(containerWidth) <= MIN_LEFT_WIDTH + MIN_RIGHT_WIDTH) {
    return base;
  }

  if (handle === "left") {
    const maxLeft = maxRepertoireColumnWidth("left", base, containerWidth);
    return {
      left: Math.min(
        maxLeft,
        Math.max(MIN_LEFT_WIDTH, Math.round(base.left + delta)),
      ),
      right: base.right,
    };
  }

  const maxRight = maxRepertoireColumnWidth("right", base, containerWidth);
  return {
    left: base.left,
    right: Math.min(
      maxRight,
      Math.max(MIN_RIGHT_WIDTH, Math.round(base.right - delta)),
    ),
  };
}

export function loadRepertoireColumnWidths(): RepertoireColumnWidths {
  try {
    const raw = localStorage.getItem(REPERTOIRE_LAYOUT_STORAGE_KEY);
    if (!raw) return defaultWidths();
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("left" in parsed) ||
      !("right" in parsed)
    ) {
      return defaultWidths();
    }
    const { left, right } = parsed;
    if (
      typeof left !== "number" ||
      !Number.isFinite(left) ||
      left <= 0 ||
      typeof right !== "number" ||
      !Number.isFinite(right) ||
      right <= 0
    ) {
      return defaultWidths();
    }
    return clampRepertoireColumnWidths({ left, right }, 0);
  } catch {
    return defaultWidths();
  }
}

export function saveRepertoireColumnWidths(
  widths: RepertoireColumnWidths,
): void {
  try {
    localStorage.setItem(REPERTOIRE_LAYOUT_STORAGE_KEY, JSON.stringify(widths));
  } catch {
    return;
  }
}
