import { Icon } from "../icons";

/**
 * Premium segmented control for recording an assessment verdict.
 * Two joined segments (positive / negative) with filled active states and an
 * integrated clear affordance shown once a decision exists.
 */

export function VerdictSwitch({
  value,
  yesLabel = "Competent",
  noLabel = "Not yet",
  yesTitle,
  noTitle,
  onYes,
  onNo,
  onClear,
  yesDisabled = false,
}: {
  /** current decision */
  value: "yes" | "no" | null;
  yesLabel?: string;
  noLabel?: string;
  yesTitle?: string;
  noTitle?: string;
  onYes: () => void;
  onNo: () => void;
  onClear?: () => void;
  yesDisabled?: boolean;
}) {
  return (
    <span className="verdict" role="group" aria-label="Assessment decision">
      <button
        type="button"
        className={`v-seg yes${value === "yes" ? " on" : ""}`}
        data-app-tooltip={yesTitle ?? yesLabel}
        aria-pressed={value === "yes"}
        disabled={yesDisabled}
        onClick={onYes}
      >
        <span className="v-label">{yesLabel}</span>
      </button>
      <button
        type="button"
        className={`v-seg no${value === "no" ? " on" : ""}`}
        data-app-tooltip={noTitle ?? noLabel}
        aria-pressed={value === "no"}
        onClick={onNo}
      >
        <span className="v-label">{noLabel}</span>
      </button>
      {value !== null && onClear && (
        <button
          type="button"
          className="v-clear"
          data-app-tooltip="Clear this decision"
          aria-label="Clear this decision"
          onClick={onClear}
        >
          <Icon name="close" size={11} />
        </button>
      )}
    </span>
  );
}
