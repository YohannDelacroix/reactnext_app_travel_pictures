import {
    StoredPhoto,
    ShootingInfo,
    UserInfo
} from '../travelmemories/types/galleryTypes';

export interface privateGallery {
    photos: StoredPhoto[];
    shootingInfo: ShootingInfo;
    unitPrice: number;
    userInfo: UserInfo;
}
