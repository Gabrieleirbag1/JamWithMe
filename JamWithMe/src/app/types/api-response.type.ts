/** Every JSON answer of the API has this shape. */
export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  content?: T;
}
