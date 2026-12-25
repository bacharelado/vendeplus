import type {ConfirmationOptions} from './confirmation';

export function adminListingRemovalConfirmation(listing:{title:string;seller:string}):ConfirmationOptions{
 return {
  title:'Remover anúncio?',
  message:'Remover “'+listing.title+'” (vendedor: '+listing.seller+')?\n\nO anúncio sai da vitrine na hora; a foto fica guardada e dá pra restaurar.',
  confirmLabel:'Remover',
  destructive:true,
 };
}
