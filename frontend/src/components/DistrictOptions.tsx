import { useTranslation } from "react-i18next";
import { PROVINCES, useDistricts } from "../lib/district";

/**
 * All districts grouped by province, for use inside a <select>. The control of the phone or browser
 * stays in charge, so typing a name and the arrow keys work as everywhere else.
 */
export default function DistrictOptions() {
  const { t } = useTranslation();
  const { list } = useDistricts();
  return PROVINCES.map((province) => {
    const districts = list.filter((district) => district.province === province);
    if (districts.length === 0) return null;
    return (
      <optgroup key={province} label={t(`provinces.${province}`)}>
        {districts.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </optgroup>
    );
  });
}
