self.addEventListener('notificationclick',event=>{
  event.notification.close()
  event.waitUntil((async()=>{
    const tabs=await clients.matchAll({includeUncontrolled:true,type:'window'})
    if(tabs.length) return tabs[0].focus()
    return clients.openWindow('./')
  })())
})
