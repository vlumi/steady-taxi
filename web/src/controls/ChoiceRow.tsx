type Props<T> = {
  title: string;
  options: { value: T; label: string }[];
  chosen: T;
  onChoose: (value: T) => void;
};

/** A titled row of buttons of which one is chosen. */
export function ChoiceRow<T extends string | boolean | number>({
  title,
  options,
  chosen,
  onChoose,
}: Props<T>) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="tools" role="radiogroup" aria-label={title}>
        {options.map((option) => (
          <button
            key={String(option.value)}
            role="radio"
            aria-checked={option.value === chosen}
            onClick={() => onChoose(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}
