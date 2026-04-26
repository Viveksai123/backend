const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

/*
  Deploy Script for EvidenceRegistry Contract
*/

async function main() {

  console.log("Starting deployment...");

  // Get contract factory
  const EvidenceRegistry = await hre.ethers.getContractFactory(
    "EvidenceRegistry"
  );

  // Deploy contract
  const contract = await EvidenceRegistry.deploy();

  // Wait until deployed
  await contract.waitForDeployment();
  const contractAddress = await contract.getAddress();

  console.log("EvidenceRegistry deployed at:");
  console.log(contractAddress);

  const networkName = hre.network.name;
  const outputDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outputDir, { recursive: true });

  const payload = {
    network: networkName,
    contract: "EvidenceRegistry",
    address: contractAddress,
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    path.join(outputDir, `${networkName}.json`),
    JSON.stringify(payload, null, 2)
  );

  // Save address (optional)
  console.log(`Saved deployment record to deployments/${networkName}.json`);
  console.log("Use this address in NEXT_PUBLIC_AVALANCHE_FUJI_CONTRACT_ADDRESS.");
}

// Run deploy
main()
  .then(() => process.exit(0))
  .catch((error) => {

    console.error("Deployment failed:");
    console.error(error);

    process.exit(1);
  });
