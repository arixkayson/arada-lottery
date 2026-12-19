-- Refresh the default hero copy on the singleton site_settings row.
-- Safe & additive: only updates text columns on id = 1; admins can still
-- override these values later from the admin settings panel.

update public.site_settings
set
  hero_title = 'ዛሬ የአንተ ቀን ሊሆን ይችላል!',
  hero_subtitle = 'አሁኑኑ ቁጥርህን ምረጥና በቀላሉ በቴሌብር ወይም በባንክ ክፈል።',
  updated_at = now()
where id = 1
  and (
    hero_title is distinct from 'ዛሬ የአንተ ቀን ሊሆን ይችላል!'
    or hero_subtitle is distinct from 'አሁኑኑ ቁጥርህን ምረጥና በቀላሉ በቴሌብር ወይም በባንክ ክፈል።'
  );

notify pgrst, 'reload schema';
