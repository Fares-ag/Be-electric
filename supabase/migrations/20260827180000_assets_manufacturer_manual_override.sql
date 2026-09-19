-- Allow admin/apps to set manufacturer explicitly; auto-detect only when manufacturer is unset.

CREATE OR REPLACE FUNCTION public.set_asset_manufacturer_from_name()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.manufacturer IS NOT NULL AND trim(NEW.manufacturer) <> '' THEN
    RETURN NEW;
  END IF;

  IF NEW.name IS NOT NULL AND trim(NEW.name) <> '' THEN
    IF upper(trim(NEW.name)) LIKE 'KOS%' THEN
      NEW.manufacturer := 'Kostad';
    ELSIF NEW."serialNumber" IS NOT NULL
      AND trim(NEW."serialNumber") <> ''
      AND upper(trim(NEW."serialNumber")) LIKE 'KOS%' THEN
      NEW.manufacturer := 'Siemens';
    ELSE
      NEW.manufacturer := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
