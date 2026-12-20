export interface Photo {
  id: string
  contentKey?: string
  filenameStem?: string
  alternateIds?: string[]
  url: string // base URL for a Google Photos thumbnail
  width: number
  height: number
  takenAt: number // milliseconds since epoch
  offset: number // capture timezone offset in milliseconds, east positive
  addedAt?: number
  place?: string
  caption?: string
  video?: boolean
}
export interface Album {
  id: string
  title: string
  photos: Photo[]
  total: number
}
export interface Post {
  id: string
  photos: Photo[]
}
export interface Story {
  id: string
  title: string
  photos: Photo[]
}
export type Order = 'mix' | 'latest' | 'oldest'
