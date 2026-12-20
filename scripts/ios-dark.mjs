// Vision checks the sample feed text first, so an empty black launch screen can't pass.
import sharp from 'sharp'

const pixels = await sharp(process.argv[2])
  .resize(100, 100, { fit: 'fill' })
  .removeAlpha()
  .greyscale()
  .raw()
  .toBuffer()
// The photo can be bright. Measure the navigation bar and masthead only.
const chrome = Buffer.concat([pixels.subarray(0, 600), pixels.subarray(9500)])
const dark = chrome.reduce((n, pixel) => n + Number(pixel < 48), 0) / chrome.length
if (dark < 0.67) {
  console.error('The feed did not default to dark on a light iPhone.')
  process.exit(1)
}
console.log('Verified dark feed on a light iPhone.')
