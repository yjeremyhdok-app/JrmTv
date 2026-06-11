import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import { Channel } from "@/utils/parsers";

const LAST_CHANNEL_KEY = "@iptv:last_channel_v2";

interface CurrentChannelContextValue {
  currentChannel: Channel | null;
  channelList: Channel[];
  setActiveChannel: (channel: Channel, list: Channel[]) => void;
  clearActiveChannel: () => void;
}

const CurrentChannelContext = createContext<CurrentChannelContextValue>({
  currentChannel: null,
  channelList: [],
  setActiveChannel: () => {},
  clearActiveChannel: () => {},
});

export function CurrentChannelProvider({ children }: { children: React.ReactNode }) {
  const [currentChannel, setCurrentChannel] = useState<Channel | null>(null);
  const [channelList, setChannelList] = useState<Channel[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(LAST_CHANNEL_KEY)
      .then((json) => {
        if (!json) return;
        const saved = JSON.parse(json) as { channel: Channel };
        if (saved?.channel) setCurrentChannel(saved.channel);
      })
      .catch(() => {});
  }, []);

  const setActiveChannel = useCallback((channel: Channel, list: Channel[]) => {
    setCurrentChannel(channel);
    setChannelList(list);
    AsyncStorage.setItem(LAST_CHANNEL_KEY, JSON.stringify({ channel })).catch(() => {});
  }, []);

  const clearActiveChannel = useCallback(() => {
    setCurrentChannel(null);
    setChannelList([]);
    AsyncStorage.removeItem(LAST_CHANNEL_KEY).catch(() => {});
  }, []);

  return (
    <CurrentChannelContext.Provider value={{ currentChannel, channelList, setActiveChannel, clearActiveChannel }}>
      {children}
    </CurrentChannelContext.Provider>
  );
}

export function useCurrentChannel() {
  return useContext(CurrentChannelContext);
}
