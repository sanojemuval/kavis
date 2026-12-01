-- Align the public storage bucket MIME allow-list with the frontend upload picker.
-- This intentionally excludes SVG, which the client upload validator does not accept.
update storage.buckets
set allowed_mime_types = array[
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
  'video/quicktime'
]
where id = 'kavis-public-assets';
