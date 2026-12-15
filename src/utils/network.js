/**
 * Manual IPv4, subnet CIDR, gateway, and MAC validation helpers.
 * Note: This module validates configuration records locally only;
 * it does not perform network scanning, ICMP ping, or live device discovery.
 */

export function parseIPv4(ip) {
  const value = String(ip || "").trim();
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 4) return null;

  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith("0")) return null;
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    result = ((result << 8) | octet) >>> 0;
  }
  return result;
}

export function formatIPv4(intVal) {
  return [
    (intVal >>> 24) & 255,
    (intVal >>> 16) & 255,
    (intVal >>> 8) & 255,
    intVal & 255,
  ].join(".");
}

export function parseSubnetCIDR(cidr) {
  const raw = String(cidr || "").trim();
  if (!raw) return null;
  const match = raw.match(/^([^/]+)\/(\d{1,2})$/);
  if (!match) return null;

  const ipInt = parseIPv4(match[1]);
  const prefix = Number(match[2]);
  if (ipInt === null || !Number.isInteger(prefix) || prefix < 1 || prefix > 32) {
    return null;
  }

  const maskInt = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  const networkInt = (ipInt & maskInt) >>> 0;
  const broadcastInt = (networkInt | (~maskInt >>> 0)) >>> 0;
  const hasHostRange = prefix <= 30;
  const firstUsableInt = hasHostRange ? (networkInt + 1) >>> 0 : networkInt;
  const lastUsableInt = hasHostRange ? (broadcastInt - 1) >>> 0 : broadcastInt;

  return {
    cidr: `${formatIPv4(networkInt)}/${prefix}`,
    prefix,
    maskInt,
    networkInt,
    broadcastInt,
    firstUsableInt,
    lastUsableInt,
    hasHostRange,
    networkStr: formatIPv4(networkInt),
    broadcastStr: formatIPv4(broadcastInt),
  };
}

export function isIpInSubnet(ipInt, parsedSubnet) {
  if (!parsedSubnet || ipInt === null) return false;
  return (ipInt & parsedSubnet.maskInt) >>> 0 === parsedSubnet.networkInt;
}

export function subnetsOverlap(cidrA, cidrB) {
  const a = parseSubnetCIDR(cidrA);
  const b = parseSubnetCIDR(cidrB);
  if (!a || !b) return false;
  return isIpInSubnet(a.networkInt, b) || isIpInSubnet(b.networkInt, a);
}

export function validateGateway(gateway, subnetCidr) {
  const gw = String(gateway || "").trim();
  if (!gw) return "";
  const gwInt = parseIPv4(gw);
  if (gwInt === null) {
    return "Enter a valid IPv4 gateway address (e.g. 10.12.1.1).";
  }
  const trimmedSubnet = String(subnetCidr || "").trim();
  if (trimmedSubnet) {
    const parsed = parseSubnetCIDR(trimmedSubnet);
    if (!parsed) {
      return "Configure a valid CIDR subnet before validating the gateway.";
    }
    if (!isIpInSubnet(gwInt, parsed)) {
      return `Gateway ${gw} does not belong to subnet ${parsed.cidr}.`;
    }
    if (parsed.hasHostRange && (gwInt === parsed.networkInt || gwInt === parsed.broadcastInt)) {
      return `Gateway cannot be the network (${parsed.networkStr}) or broadcast (${parsed.broadcastStr}) address.`;
    }
  }
  return "";
}

export function validateMacAddress(mac) {
  const raw = String(mac || "").trim();
  if (!raw) return "";
  const valid = /^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/.test(raw);
  return valid
    ? ""
    : "Enter a valid MAC address (e.g. 00:1B:44:11:3A:B7) or leave blank.";
}

export function validateWorkstationIP(
  ip,
  {
    lab,
    allLabs = [],
    excludePcId = null,
    extraReservedIps = [],
    infraDevices = [],
    networks = [],
  },
) {
  const raw = String(ip || "").trim();
  if (!raw || raw.toLowerCase() === "unassigned") {
    return "";
  }

  const ipInt = parseIPv4(raw);
  if (ipInt === null) {
    return "Enter a valid IPv4 address with four octets from 0 to 255 (e.g. 10.12.1.101), or leave blank for unassigned.";
  }

  if (ipInt === 0) {
    return "0.0.0.0 cannot be assigned to a workstation.";
  }

  const subnetRaw = String(lab?.subnet || "").trim();
  let parsedSubnet = null;
  if (subnetRaw) {
    parsedSubnet = parseSubnetCIDR(subnetRaw);
    if (!parsedSubnet) {
      return `Laboratory subnet "${subnetRaw}" is invalid. Update the lab subnet first.`;
    }
    if (!isIpInSubnet(ipInt, parsedSubnet)) {
      return `IP ${raw} is outside laboratory subnet ${parsedSubnet.cidr} (usable range ${formatIPv4(parsedSubnet.firstUsableInt)}–${formatIPv4(parsedSubnet.lastUsableInt)}).`;
    }
    if (parsedSubnet.hasHostRange && ipInt === parsedSubnet.networkInt) {
      return `IP ${raw} is the network address for ${parsedSubnet.cidr} and cannot be assigned to a PC.`;
    }
    if (parsedSubnet.hasHostRange && ipInt === parsedSubnet.broadcastInt) {
      return `IP ${raw} is the broadcast address for ${parsedSubnet.cidr} and cannot be assigned to a PC.`;
    }
  }

  // Check reserved gateway on current lab and any overlapping-subnet labs
  const gatewayCandidates = [
    ...(lab?.gateway ? [{ labName: lab.name, gw: lab.gateway }] : []),
    ...allLabs
      .filter((other) => other.id !== lab?.id && other.gateway)
      .filter((other) => !subnetRaw || !other.subnet || subnetsOverlap(subnetRaw, other.subnet))
      .map((other) => ({ labName: other.name, gw: other.gateway })),
  ];

  for (const candidate of gatewayCandidates) {
    const gwInt = parseIPv4(candidate.gw);
    if (gwInt !== null && gwInt === ipInt) {
      return `IP ${raw} is reserved as the default gateway (${candidate.labName}) and cannot be assigned to a PC.`;
    }
  }

  // Duplicate check within the same network (same/overlapping subnet, or all labs if no subnet)
  for (const otherLab of allLabs) {
    const sameNetwork =
      otherLab.id === lab?.id ||
      !subnetRaw ||
      !otherLab.subnet ||
      subnetsOverlap(subnetRaw, otherLab.subnet);
    if (!sameNetwork) continue;

    for (const pc of otherLab.workstations || []) {
      if (pc.id === excludePcId) continue;
      if (pc.status === "Decommissioned") continue;
      const existingInt = parseIPv4(pc.ip);
      if (existingInt !== null && existingInt === ipInt) {
        return `Duplicate IP: ${raw} is already assigned to ${pc.hostname} (${otherLab.name}, Seat ${pc.seat}).`;
      }
    }
  }

  // Check infrastructure devices (servers & network devices) on same/overlapping subnet
  for (const dev of infraDevices) {
    if (dev.status === "Decommissioned" || !dev.ip) continue;
    const devNet = networks.find((n) => n.id === dev.networkId);
    const devSubnet = devNet?.subnet || "";
    const sameNet =
      !subnetRaw || !devSubnet || subnetsOverlap(subnetRaw, devSubnet);
    if (!sameNet) continue;
    const devInt = parseIPv4(dev.ip);
    if (devInt !== null && devInt === ipInt) {
      return `Duplicate IP: ${raw} is already assigned to infrastructure device ${dev.name} (${dev.id}).`;
    }
  }

  for (const reserved of extraReservedIps) {
    const resInt = parseIPv4(reserved.ip);
    if (resInt !== null && resInt === ipInt) {
      return `Duplicate IP in batch/import: ${raw} conflicts with ${reserved.label}.`;
    }
  }

  return "";
}

/**
 * Validates Server or Network Device IP addresses against configured networks,
 * isolating overlapping ranges when distinct networkIds are specified.
 */
export function validateInfraIp(
  ip,
  {
    networkId = "",
    networks = [],
    servers = [],
    networkDevices = [],
    labs = [],
    labConnections = [],
    excludeEntityId = null,
    extraReservedIps = [],
  },
) {
  const raw = String(ip || "").trim();
  if (!raw || raw.toLowerCase() === "unassigned") {
    return "";
  }

  const ipInt = parseIPv4(raw);
  if (ipInt === null) {
    return "Enter a valid IPv4 address with four octets from 0 to 255 (e.g. 10.12.0.15), or leave blank for unassigned.";
  }
  if (ipInt === 0) {
    return "0.0.0.0 cannot be assigned to a device.";
  }

  const targetNetwork = networks.find((n) => n.id === networkId) || null;
  if (targetNetwork?.subnet) {
    const parsed = parseSubnetCIDR(targetNetwork.subnet);
    if (!parsed) {
      return `Configured network subnet "${targetNetwork.subnet}" is invalid.`;
    }
    if (!isIpInSubnet(ipInt, parsed)) {
      return `IP ${raw} is outside ${targetNetwork.name} subnet ${parsed.cidr} (usable range ${formatIPv4(parsed.firstUsableInt)}–${formatIPv4(parsed.lastUsableInt)}).`;
    }
    if (parsed.hasHostRange && ipInt === parsed.networkInt) {
      return `IP ${raw} is the network address for ${parsed.cidr} and cannot be assigned.`;
    }
    if (parsed.hasHostRange && ipInt === parsed.broadcastInt) {
      return `IP ${raw} is the broadcast address for ${parsed.cidr} and cannot be assigned.`;
    }
  }

  if (targetNetwork?.gateway) {
    const gwInt = parseIPv4(targetNetwork.gateway);
    if (gwInt !== null && gwInt === ipInt) {
      return `IP ${raw} is reserved as the gateway for ${targetNetwork.name}.`;
    }
  }

  const isSameIsolatedScope = (otherNetId, otherSubnet) => {
    if (networkId && otherNetId) {
      if (networkId === otherNetId) return true;
      // Distinct explicit networkIds allow isolated overlapping ranges
      return false;
    }
    if (targetNetwork?.subnet && otherSubnet) {
      return subnetsOverlap(targetNetwork.subnet, otherSubnet);
    }
    return true;
  };

  for (const srv of servers) {
    if (srv.id === excludeEntityId || srv.status === "Decommissioned") continue;
    const otherNet = networks.find((n) => n.id === srv.networkId);
    if (!isSameIsolatedScope(srv.networkId, otherNet?.subnet)) continue;
    const existingInt = parseIPv4(srv.ip);
    if (existingInt !== null && existingInt === ipInt) {
      return `Duplicate IP: ${raw} is already assigned to server ${srv.name} (${srv.hostname}).`;
    }
  }

  for (const dev of networkDevices) {
    if (dev.id === excludeEntityId || dev.status === "Decommissioned") continue;
    const otherNet = networks.find((n) => n.id === dev.networkId);
    if (!isSameIsolatedScope(dev.networkId, otherNet?.subnet)) continue;
    const existingInt = parseIPv4(dev.ip);
    if (existingInt !== null && existingInt === ipInt) {
      return `Duplicate IP: ${raw} is already assigned to network device ${dev.name} (${dev.id}).`;
    }
  }

  // Check lab PCs connected to or matching this network
  for (const lab of labs) {
    const conn = labConnections.find(
      (c) => c.labId === lab.id && c.networkId === networkId && c.status !== "Disabled",
    );
    const sameScope = networkId
      ? Boolean(conn)
      : targetNetwork?.subnet && lab.subnet
        ? subnetsOverlap(targetNetwork.subnet, lab.subnet)
        : true;
    if (!sameScope) continue;

    if (lab.gateway && parseIPv4(lab.gateway) === ipInt) {
      return `IP ${raw} is reserved as the gateway for ${lab.name}.`;
    }
    for (const pc of lab.workstations || []) {
      if (pc.status === "Decommissioned") continue;
      if (parseIPv4(pc.ip) === ipInt) {
        return `Duplicate IP: ${raw} is already assigned to workstation ${pc.hostname} in ${lab.name}.`;
      }
    }
  }

  for (const reserved of extraReservedIps) {
    const resInt = parseIPv4(reserved.ip);
    if (resInt !== null && resInt === ipInt) {
      return `Duplicate IP in CSV batch: ${raw} conflicts with ${reserved.label}.`;
    }
  }

  return "";
}
