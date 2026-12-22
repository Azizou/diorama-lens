import type { SamplePhoto } from '../types/diorama';

export function resolvePublicAssetUrl(relativePath: string, baseUrl = import.meta.env.BASE_URL): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const normalizedPath = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${normalizedBase}${normalizedPath}`;
}

export function getSamplePhotos(baseUrl = import.meta.env.BASE_URL): SamplePhoto[] {
  return [
    {
      id: 'alpine-stag',
      title: 'Highland Stag',
      subtitle: 'Natural History Plate I',
      url: resolvePublicAssetUrl('samples/alpine-stag.jpg', baseUrl),
      caption: 'Layered alpine heather, granite ridge, and distant misty peaks',
    },
    {
      id: 'botanical-conservatory',
      title: 'Victorian Conservatory',
      subtitle: 'Botanical Archive II',
      url: resolvePublicAssetUrl('samples/botanical-conservatory.jpg', baseUrl),
      caption: 'Wrought-iron arch framing sunlit tree ferns and glass domes',
    },
    {
      id: 'lantern-shrine',
      title: 'Cedar Lantern Path',
      subtitle: 'Twilight Study III',
      url: resolvePublicAssetUrl('samples/lantern-shrine.jpg', baseUrl),
      caption: 'Mossy stone lantern overlooking receding mountain shrine steps',
    },
  ];
}
