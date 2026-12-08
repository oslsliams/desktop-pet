import type { PetApi } from "../../preload";
declare global {
  interface Window {
    pet: PetApi;
  }
}
export const api = window.pet;
