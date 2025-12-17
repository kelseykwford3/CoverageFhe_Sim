pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract CoverageFhe_Sim is ZamaEthereumConfig {
    
    // Encrypted coordinates and coverage data storage
    struct CoverageData {
        euint32 encryptedX;               // Encrypted X coordinate
        euint32 encryptedY;               // Encrypted Y coordinate
        euint32 encryptedSignal;          // Encrypted signal strength
        uint256 publicLocation;           // Public location identifier
        address owner;                    // Data owner address
        uint256 timestamp;                // Creation timestamp
        uint32 decryptedSignal;           // Decrypted signal strength
        bool isVerified;                  // Verification status
    }
    
    // Mapping to store coverage data by ID
    mapping(string => CoverageData) public coverageData;
    
    // Array to store all coverage IDs
    string[] public coverageIds;
    
    // Events for data creation and verification
    event CoverageDataCreated(string indexed coverageId, address indexed owner);
    event DecryptionVerified(string indexed coverageId, uint32 decryptedSignal);
    
    // Contract constructor
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create new coverage data entry
    function createCoverageData(
        string calldata coverageId,
        externalEuint32 encryptedX,
        bytes calldata xProof,
        externalEuint32 encryptedY,
        bytes calldata yProof,
        externalEuint32 encryptedSignal,
        bytes calldata signalProof,
        uint256 publicLocation
    ) external {
        // Ensure coverage ID doesn't already exist
        require(bytes(coverageData[coverageId].owner).length == 0, "Coverage data already exists");
        
        // Validate encrypted inputs
        require(FHE.isInitialized(FHE.fromExternal(encryptedX, xProof)), "Invalid encrypted X");
        require(FHE.isInitialized(FHE.fromExternal(encryptedY, yProof)), "Invalid encrypted Y");
        require(FHE.isInitialized(FHE.fromExternal(encryptedSignal, signalProof)), "Invalid encrypted signal");
        
        // Store coverage data
        coverageData[coverageId] = CoverageData({
            encryptedX: FHE.fromExternal(encryptedX, xProof),
            encryptedY: FHE.fromExternal(encryptedY, yProof),
            encryptedSignal: FHE.fromExternal(encryptedSignal, signalProof),
            publicLocation: publicLocation,
            owner: msg.sender,
            timestamp: block.timestamp,
            decryptedSignal: 0,
            isVerified: false
        });
        
        // Allow contract to use encrypted values
        FHE.allowThis(coverageData[coverageId].encryptedX);
        FHE.allowThis(coverageData[coverageId].encryptedY);
        FHE.allowThis(coverageData[coverageId].encryptedSignal);
        
        // Make encrypted values publicly decryptable
        FHE.makePubliclyDecryptable(coverageData[coverageId].encryptedX);
        FHE.makePubliclyDecryptable(coverageData[coverageId].encryptedY);
        FHE.makePubliclyDecryptable(coverageData[coverageId].encryptedSignal);
        
        // Add coverage ID to array
        coverageIds.push(coverageId);
        
        // Emit creation event
        emit CoverageDataCreated(coverageId, msg.sender);
    }
    
    // Function to verify signal decryption
    function verifySignalDecryption(
        string calldata coverageId, 
        bytes memory abiEncodedClearSignal,
        bytes memory decryptionProof
    ) external {
        // Ensure coverage data exists
        require(bytes(coverageData[coverageId].owner).length > 0, "Coverage data does not exist");
        // Prevent duplicate verification
        require(!coverageData[coverageId].isVerified, "Data already verified");
        
        // Prepare ciphertexts for verification
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(coverageData[coverageId].encryptedSignal);
        
        // Verify decryption proof
        FHE.checkSignatures(cts, abiEncodedClearSignal, decryptionProof);
        
        // Decode and store decrypted signal
        uint32 decodedSignal = abi.decode(abiEncodedClearSignal, (uint32));
        
        coverageData[coverageId].decryptedSignal = decodedSignal;
        coverageData[coverageId].isVerified = true;
        
        // Emit verification event
        emit DecryptionVerified(coverageId, decodedSignal);
    }
    
    // Getter for encrypted X coordinate
    function getEncryptedX(string calldata coverageId) external view returns (euint32) {
        require(bytes(coverageData[coverageId].owner).length > 0, "Coverage data does not exist");
        return coverageData[coverageId].encryptedX;
    }
    
    // Getter for encrypted Y coordinate
    function getEncryptedY(string calldata coverageId) external view returns (euint32) {
        require(bytes(coverageData[coverageId].owner).length > 0, "Coverage data does not exist");
        return coverageData[coverageId].encryptedY;
    }
    
    // Getter for encrypted signal
    function getEncryptedSignal(string calldata coverageId) external view returns (euint32) {
        require(bytes(coverageData[coverageId].owner).length > 0, "Coverage data does not exist");
        return coverageData[coverageId].encryptedSignal;
    }
    
    // Getter for full coverage data
    function getCoverageData(string calldata coverageId) external view returns (
        uint256 publicLocation,
        address owner,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedSignal
    ) {
        require(bytes(coverageData[coverageId].owner).length > 0, "Coverage data does not exist");
        CoverageData storage data = coverageData[coverageId];
        
        return (
            data.publicLocation,
            data.owner,
            data.timestamp,
            data.isVerified,
            data.decryptedSignal
        );
    }
    
    // Getter for all coverage IDs
    function getAllCoverageIds() external view returns (string[] memory) {
        return coverageIds;
    }
    
    // Availability check
    function isAvailable() public pure returns (bool) {
        return true;
    }
}